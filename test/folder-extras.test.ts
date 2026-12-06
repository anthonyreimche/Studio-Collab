// The shared folder's 1.1 parts against a real temp folder: parcels left for
// one member, and compaction (a snapshot in place of a member's older log),
// down to three engines that keep the same state through it.

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { deriveRoom, makeRoomCode } from "../src/crypto/room";
import { Engine } from "../src/sync/engine";
import { memoryLocalStore } from "../src/sync/local-store";
import { FolderTransport, type FolderTransportOptions } from "../src/transport/folder";
import type { ReceivedEntry, TransportSink } from "../src/transport/types";
import { nodeFolder } from "./support/node-folder";

const ROOM = "0123456789abcdef0123456789abcdef";
const ANA = "aaaaaaaaaaaaaaaa";
const BEN = "bbbbbbbbbbbbbbbb";
const CY = "cccccccccccccccc";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "studio-collab-extras-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const memberDir = (member: string, roomId = ROOM) => join(dir, ".studio-collab", roomId, "members", member);

function transport(member: string, extra: Partial<FolderTransportOptions> = {}) {
  return new FolderTransport({ root: nodeFolder(dir), roomId: ROOM, memberId: member, pollMs: 0, ...extra });
}

function listener() {
  const heard = { entries: [] as ReceivedEntry[], parcels: [] as ReceivedEntry[] };
  const sink: TransportSink = {
    entries: (batch) => void heard.entries.push(...batch),
    presence: () => {},
    status: () => {},
    parcel: (batch) => void heard.parcels.push(...batch),
  };
  return { heard, sink };
}

describe("FolderTransport farewell", () => {
  it("writes the last presence at once, and a heartbeat still queued doesn't write over it", async () => {
    const ana = transport(ANA);
    await ana.start(listener().sink);
    const queued = ana.publishPresence("s1.heartbeat");
    ana.farewell("s1.left");
    await queued;
    await new Promise((r) => setTimeout(r, 20));
    expect(readFileSync(join(memberDir(ANA), "presence.log"), "utf8")).toBe("s1.left\n");
    await ana.publishPresence("s1.later");
    expect(readFileSync(join(memberDir(ANA), "presence.log"), "utf8")).toBe("s1.left\n");
  });
});

describe("FolderTransport parcels", () => {
  it("leaves parcels for one member, who reads them once; nobody else does", async () => {
    const ana = transport(ANA);
    const ben = transport(BEN);
    const cy = transport(CY);
    const forBen = listener();
    const forCy = listener();
    await ana.start(listener().sink);
    await ben.start(forBen.sink);
    await cy.start(forCy.sink);
    await ana.sendParcel(BEN, ["s1.part1", "s1.part2"]);
    await ben.poll();
    await cy.poll();
    await ben.poll();
    expect(forBen.heard.parcels).toEqual([
      { data: "s1.part1", origin: ANA },
      { data: "s1.part2", origin: ANA },
    ]);
    expect(forCy.heard.parcels).toEqual([]);
    expect(forBen.heard.entries).toEqual([]);
  });

  it("reads a parcel file only while it grows, and not again once it has all of it", async () => {
    const ana = transport(ANA);
    const reads: string[] = [];
    const ben = new FolderTransport({ root: nodeFolder(dir, reads), roomId: ROOM, memberId: BEN, pollMs: 0 });
    const forBen = listener();
    await ana.start(listener().sink);
    await ben.start(forBen.sink);
    // A file still arriving: no end line yet, and the same size between polls.
    const box = join(memberDir(ANA), "parcels");
    mkdirSync(box, { recursive: true });
    writeFileSync(join(box, `${BEN}-${Date.now()}-0a0b0c0d.log`), "s1.early\n");
    await ben.poll();
    const parcelReads = () => reads.filter((r) => r.includes("parcels")).length;
    const once = parcelReads();
    await ben.poll();
    expect(parcelReads()).toBe(once);
    await ana.sendParcel(BEN, ["s1.part"]);
    await ben.poll();
    const after = parcelReads();
    await ben.poll();
    await ben.poll();
    expect(parcelReads()).toBe(after);
    expect(forBen.heard.parcels.map((p) => p.data)).toEqual(["s1.early", "s1.part"]);
  });

  it("writes a parcel as it is made, from a stream", async () => {
    const ana = transport(ANA);
    const ben = transport(BEN);
    const forBen = listener();
    await ana.start(listener().sink);
    await ben.start(forBen.sink);
    async function* parts() {
      for (let i = 0; i < 3; i++) yield `s1.part${i}`;
    }
    await ana.sendParcel(BEN, parts(), "00112233aabbccdd");
    await ben.poll();
    expect(forBen.heard.parcels.map((p) => p.data)).toEqual(["s1.part0", "s1.part1", "s1.part2"]);
  });

  it("forgets a parcel once its recipient has it, and clears old ones as it polls", async () => {
    let now = 1_000_000;
    const ana = transport(ANA, { now: () => now });
    await ana.start(listener().sink);
    await ana.sendParcel(BEN, ["s1.a"], "00112233aabbccdd");
    await ana.sendParcel(CY, ["s1.b"], "99887766aabbccdd");
    const box = join(memberDir(ANA), "parcels");
    expect(readdirSync(box)).toHaveLength(2);
    await ana.forgetParcel(BEN, "00112233aabbccdd");
    expect(readdirSync(box)).toHaveLength(1);
    now += 2 * 60 * 60_000;
    await ana.poll();
    expect(readdirSync(box)).toHaveLength(0);
  });
});

describe("FolderTransport compaction", () => {
  it("puts a snapshot in place of the member's older log, which a reader joining later reads instead", async () => {
    const ana = transport(ANA, { maxSegmentLines: 5 });
    await ana.start(listener().sink);
    await ana.publish(Array.from({ length: 12 }, (_, i) => `s1.op${i}`));
    expect(readdirSync(memberDir(ANA)).filter((n) => n.startsWith("ops-"))).toHaveLength(3);

    const ben = transport(BEN);
    const early = listener();
    await ben.start(early.sink);
    expect(early.heard.entries).toHaveLength(12);

    await ana.compact(["s1.snapA", "s1.snapB"]);
    await ana.publish(["s1.after"]);
    const files = readdirSync(memberDir(ANA)).sort();
    expect(files.filter((n) => n.startsWith("ops-"))).toHaveLength(1);
    expect(files.filter((n) => n.startsWith("snap-"))).toEqual(["snap-000001.log"]);

    await ben.poll();
    expect(early.heard.entries.map((e) => e.data).slice(12)).toEqual(["s1.snapA", "s1.snapB", "s1.after"]);

    const cy = transport(CY);
    const late = listener();
    await cy.start(late.sink);
    expect(late.heard.entries.filter((e) => e.origin === ANA).map((e) => e.data)).toEqual(["s1.snapA", "s1.snapB", "s1.after"]);
  });

  it("keeps only the newest snapshot, and reads only that one", async () => {
    const ana = transport(ANA);
    await ana.start(listener().sink);
    await ana.publish(["s1.a"]);
    await ana.compact(["s1.first"]);
    await ana.publish(["s1.b"]);
    await ana.compact(["s1.second"]);
    expect(readdirSync(memberDir(ANA)).filter((n) => n.startsWith("snap-"))).toEqual(["snap-000002.log"]);
    const ben = transport(BEN);
    const heard = listener();
    await ben.start(heard.sink);
    expect(heard.heard.entries.map((e) => e.data)).toEqual(["s1.second"]);
  });

  it("goes on after a restart, numbering past the segments it removed", async () => {
    const ana = transport(ANA, { maxSegmentLines: 2 });
    await ana.start(listener().sink);
    await ana.publish(["s1.a", "s1.b", "s1.c"]);
    await ana.compact(["s1.snap"]);
    await ana.stop();
    const again = transport(ANA, { maxSegmentLines: 2 });
    await again.start(listener().sink);
    await again.publish(["s1.d"]);
    expect(existsSync(join(memberDir(ANA), "ops-000001.log"))).toBe(false);
    const ben = transport(BEN);
    const heard = listener();
    await ben.start(heard.sink);
    expect(heard.heard.entries.map((e) => e.data)).toEqual(["s1.snap", "s1.d"]);
  });
});

describe("compaction through a shared folder, end to end", () => {
  async function rig(versions: Record<string, string> = {}) {
    const room = await deriveRoom(makeRoomCode());
    const engines: Engine[] = [];
    const transports: FolderTransport[] = [];
    const engine = (id: string) => {
      const e = new Engine({
        appVersion: versions[id] ?? "1.1.0",
        room,
        memberId: id,
        name: () => id.slice(0, 1),
        transport: () => {
          const t = new FolderTransport({ root: nodeFolder(dir), roomId: room.roomId, memberId: id, pollMs: 0, maxSegmentLines: 4 });
          transports.push(t);
          return t;
        },
        store: memoryLocalStore(),
        flushMs: 0,
        compactEvery: 0,
      });
      engines.push(e);
      return e;
    };
    const settle = async () => {
      for (let round = 0; round < 2; round++) {
        for (const e of engines) await e.idle();
        for (let i = 0; i < 3; i++) for (const t of transports) await t.poll();
      }
      for (const e of engines) await e.idle();
    };
    /** Every engine says where it is now, and the others read it. */
    const announce = async () => {
      for (const e of engines) await e.announce();
      await settle();
    };
    return { room, engines, engine, settle, announce };
  }

  it("leaves three members, one joining after, with the same state", async () => {
    const { room, engines, engine, settle, announce } = await rig();
    try {
      const ana = engine(ANA);
      const ben = engine(BEN);
      await ana.start();
      await ben.start();
      for (let i = 0; i < 20; i++) {
        ana.record([["p:a.jpg", "rating", i % 6]]);
        ben.record([["p:a.jpg", `kw/k${i}`, true]]);
        if (i % 2) ben.record([["p:b.jpg", "rating", i % 6]]);
        await settle();
      }
      ana.record([["p:b.jpg", "label", "red"]]);
      await settle();
      await announce();
      expect(await ana.compact()).toBe(true);
      expect(await ben.compact()).toBe(true);
      ben.record([["p:a.jpg", "flag", "pick"]]);
      await settle();
      expect(readdirSync(memberDir(ANA, room.roomId)).filter((n) => n.startsWith("ops-")).length).toBeLessThanOrEqual(1);

      const cy = engine(CY);
      await cy.start();
      await settle();
      const entities = (e: Engine) => JSON.stringify(e.state.toJSON().entities);
      expect(entities(cy)).toBe(entities(ana));
      expect(entities(ben)).toBe(entities(ana));
      expect(cy.state.value("p:a.jpg", "flag")).toBe("pick");
      expect(cy.state.value("p:b.jpg", "label")).toBe("red");
    } finally {
      await Promise.all(engines.map((e) => e.stop()));
    }
  });

  it("doesn't compact while a member hasn't said it reads snapshots", async () => {
    const { room, engines, engine, settle, announce } = await rig({ [BEN]: "1.0.2" });
    try {
      const ana = engine(ANA);
      const ben = engine(BEN);
      await ana.start();
      await ben.start();
      ana.record([["p:a.jpg", "rating", 3]]);
      await settle();
      await announce();
      expect(await ana.compact()).toBe(false);
      expect(readdirSync(memberDir(ANA, room.roomId)).filter((n) => n.startsWith("snap-"))).toEqual([]);
    } finally {
      await Promise.all(engines.map((e) => e.stop()));
    }
  });

  it("doesn't compact until every member has taken all of this member's ops", async () => {
    const { engines, engine, settle, announce } = await rig();
    try {
      const ana = engine(ANA);
      const ben = engine(BEN);
      await ana.start();
      await ben.start();
      ana.record([["p:a.jpg", "rating", 3]]);
      await settle();
      await announce();
      ana.record([["p:a.jpg", "flag", "pick"]]);
      await settle();
      expect(await ana.compact()).toBe(false);
      await announce();
      expect(await ana.compact()).toBe(true);
    } finally {
      await Promise.all(engines.map((e) => e.stop()));
    }
  });
});
