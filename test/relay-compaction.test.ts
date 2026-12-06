// Compaction on the relay: a member pushes a snapshot of the state, then asks
// the relay to drop every entry the snapshot stands in for. The room module,
// the Node relay (through a restart), its socket and HTTPS messages, the
// extension's relay transport, and parcels passed over the relay's socket.

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createRelayServer } from "../relay/node/server.mjs";
import { LIMITS, Room, memoryStore } from "../relay/shared/room.mjs";
import { RelayTransport, type RelayTransportOptions } from "../src/transport/relay";
import type { ReceivedEntry, TransportSink } from "../src/transport/types";

const ROOM = "0123456789abcdef0123456789abcdef";
const TOKEN = "T".repeat(43);
const ANA = "aaaaaaaaaaaaaaaa";
const BEN = "bbbbbbbbbbbbbbbb";

const relays: ReturnType<typeof createRelayServer>[] = [];
const transports: RelayTransport[] = [];
const temp: string[] = [];
afterEach(async () => {
  await Promise.all(transports.splice(0).map((t) => t.stop()));
  await Promise.all(relays.splice(0).map((r) => r.close()));
  for (const d of temp.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function relay(port = 0, dataDir: string | null = null) {
  const r = createRelayServer({ dataDir });
  relays.push(r);
  const bound = await r.listen(port, "127.0.0.1");
  return { relay: r, port: bound, base: `http://127.0.0.1:${bound}` };
}

function listener() {
  const heard = { data: [] as string[], parcels: [] as ReceivedEntry[], signals: [] as string[] };
  const sink: TransportSink = {
    entries: (batch) => void heard.data.push(...batch.map((e) => e.data)),
    presence: () => {},
    status: () => {},
    parcel: (batch) => void heard.parcels.push(...batch),
    signal: (blob) => void heard.signals.push(blob),
  };
  return { heard, sink };
}

function transport(base: string, member: string, mode: RelayTransportOptions["mode"]) {
  let cursor = 0;
  const t = new RelayTransport({
    baseUrl: base,
    roomId: ROOM,
    token: TOKEN,
    memberId: member,
    mode,
    fetch: (url, init) => fetch(url, init),
    openSocket: (url) => new WebSocket(url),
    cursor: { get: () => cursor, set: (n) => void (cursor = n) },
    retryMs: [20, 100],
    pollWaitS: 1,
  });
  transports.push(t);
  return { t, cursor: () => cursor };
}

async function until(check: () => boolean, ms = 3000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe("Room push with a snapshot", () => {
  it("keeps the snapshot and, with its last push, drops every entry it stands in for, keeping the numbering", async () => {
    const room = new Room(memoryStore());
    await room.push(["s1.a", "s1.b", "s1.c", "s1.d"]);
    const full = (await room.loaded()).bytes;
    expect((await room.push(["s1.snap1"], { through: 2, last: false })).seqs).toEqual([5]);
    expect((await room.since(0)).entries.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5]);
    expect((await room.push(["s1.snap2"], { through: 2, last: true })).seqs).toEqual([6]);
    expect((await room.since(0)).entries.map((e) => e.seq)).toEqual([3, 4, 5, 6]);
    expect((await room.push(["s1.e"])).seqs).toEqual([7]);
    const meta = await room.loaded();
    expect(meta.count).toBe(5);
    expect(meta.bytes).toBeLessThan(full + 30);
  });

  it("compacts a room too full for another push", async () => {
    const saved = LIMITS.roomEntries;
    LIMITS.roomEntries = 3;
    try {
      const room = new Room(memoryStore());
      await room.push(["s1.a", "s1.b", "s1.c"]);
      expect(await room.push(["s1.more"])).toEqual({ error: "room-full" });
      expect((await room.push(["s1.snap"], { through: 3, last: true })).seqs).toEqual([4]);
      expect((await room.push(["s1.more"])).seqs).toEqual([5]);
    } finally {
      LIMITS.roomEntries = saved;
    }
  });

  it("refuses a snapshot whose place isn't one", async () => {
    const room = new Room(memoryStore());
    await room.push(["s1.a"]);
    expect(await room.push(["s1.snap"], { through: 9, last: true })).toEqual({ error: "bad-request" });
    expect(await room.push(["s1.snap"], { through: 1.5, last: true })).toEqual({ error: "bad-request" });
    expect(await room.push(["s1.snap"], { through: -1, last: true })).toEqual({ error: "bad-request" });
  });
});

describe("Node relay compaction", () => {
  it("keeps the compacted room through a restart, in a smaller file", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "studio-collab-compact-"));
    temp.push(dataDir);
    const first = await relay(0, dataDir);
    const ana = transport(first.base, ANA, "socket");
    await ana.t.start(listener().sink);
    await ana.t.publish(Array.from({ length: 20 }, (_, i) => `s1.${"x".repeat(200)}${i}`));
    const before = readFileSync(join(dataDir, `${ROOM}.jsonl`), "utf8").length;
    await until(() => ana.cursor() === 20);
    await ana.t.compact(["s1.snapshot"], 20);
    expect(readFileSync(join(dataDir, `${ROOM}.jsonl`), "utf8").length).toBeLessThan(before / 4);
    await ana.t.stop();
    await first.relay.close();
    relays.splice(relays.indexOf(first.relay), 1);

    const second = await relay(first.port, dataDir);
    const ben = listener();
    await transport(second.base, BEN, "socket").t.start(ben.sink);
    await until(() => ben.heard.data.length === 1);
    expect(ben.heard.data).toEqual(["s1.snapshot"]);
  });
});

for (const mode of ["socket", "poll"] as const) {
  describe(`RelayTransport compaction (${mode})`, () => {
    it("pushes the snapshot, then has the relay drop what it stands in for", async () => {
      const { base } = await relay();
      const ana = transport(base, ANA, mode);
      await ana.t.start(listener().sink);
      await ana.t.publish(["s1.one", "s1.two", "s1.three"]);
      await until(() => ana.cursor() === 3);
      await ana.t.compact(["s1.snap"], 3);
      await ana.t.publish(["s1.after"]);
      const ben = listener();
      await transport(base, BEN, mode).t.start(ben.sink);
      await until(() => ben.heard.data.length === 2);
      expect(ben.heard.data).toEqual(["s1.snap", "s1.after"]);
    });
  });
}

describe("RelayTransport against a relay from before compaction", () => {
  it("refuses to compact, pushing nothing", async () => {
    const pushed: string[] = [];
    let cursor = 0;
    const t = new RelayTransport({
      baseUrl: "https://relay.example",
      roomId: ROOM,
      token: TOKEN,
      memberId: ANA,
      mode: "poll",
      fetch: async (url, init) => {
        if (url.endsWith("/v1/health")) return Response.json({ ok: true, protocol: 1 });
        if (init.method === "POST") pushed.push(url);
        return Response.json({ head: 0, entries: [], more: false });
      },
      cursor: { get: () => cursor, set: (n) => void (cursor = n) },
    });
    await expect(t.compact(["s1.snap"], 5)).rejects.toThrow(/newer version/);
    expect(pushed).toEqual([]);
  });
});

describe("RelayTransport pushes", () => {
  it("splits a push too big for one message", async () => {
    const { base } = await relay();
    const ana = transport(base, ANA, "socket");
    await ana.t.start(listener().sink);
    const big = Array.from({ length: 40 }, (_, i) => `s1.${i}${"y".repeat(250 * 1024)}`);
    await ana.t.publish(big);
    await until(() => ana.cursor() === 40, 10_000);
  });
});

describe("RelayTransport parcels", () => {
  it("passes a parcel over the socket to the member it is for alone, never kept", async () => {
    const { base } = await relay();
    const ana = transport(base, ANA, "socket");
    const ben = listener();
    const cy = listener();
    await ana.t.start(listener().sink);
    await transport(base, BEN, "socket").t.start(ben.sink);
    await transport(base, "dddddddddddddddd", "socket").t.start(cy.sink);
    async function* parts() {
      yield "s1.part";
    }
    await ana.t.sendParcel(BEN, parts());
    await until(() => ben.heard.parcels.length === 1);
    await new Promise((r) => setTimeout(r, 50));
    expect(ben.heard.parcels).toEqual([{ data: "s1.part", origin: ANA }]);
    expect(ben.heard.signals).toEqual([]);
    expect(cy.heard.parcels).toEqual([]);
    const later = listener();
    await transport(base, "cccccccccccccccc", "socket").t.start(later.sink);
    expect(later.heard.data).toEqual([]);
  });

  it("can't carry one over HTTPS requests", async () => {
    const { base } = await relay();
    const ana = transport(base, ANA, "poll");
    await ana.t.start(listener().sink);
    await expect(ana.t.sendParcel(BEN, ["s1.part"])).rejects.toThrow(/live connection/);
  });
});
