// The engine's 1.1 parts over an in-memory medium: the activity feed, parcels
// for one member, and compaction (a snapshot in place of the log), which must
// leave every member, and one who joins afterwards, with the same state.

import { afterEach, describe, expect, it, vi } from "vitest";
import { deriveRoom, makeRoomCode, type Room } from "../src/crypto/room";
import { Engine, type EngineOptions } from "../src/sync/engine";
import { memoryLocalStore, type LocalStore } from "../src/sync/local-store";
import type { FieldValue } from "../src/sync/state";
import { Hub, type HubTransport } from "./support/hub";

const P = "p:Day 1/IMG_0042.CR3";
const Q = "p:Day 1/IMG_0043.CR3";
const ANA = "aaaaaaaaaaaaaaaa";
const BEN = "bbbbbbbbbbbbbbbb";
const CY = "cccccccccccccccc";

const engines: Engine[] = [];
afterEach(async () => {
  await Promise.all(engines.splice(0).map((e) => e.stop()));
});

function member(room: Room, hub: Hub, id: string, extra: Partial<EngineOptions> & { store?: LocalStore } = {}) {
  let made: HubTransport | null = null;
  const store = extra.store ?? memoryLocalStore();
  const engine = new Engine({
    room,
    memberId: id,
    name: () => (id === ANA ? "Ana" : id === BEN ? "Ben" : "Cy"),
    transport: (cursor) => (made = hub.transport(id, cursor)),
    store,
    flushMs: 0,
    compactEvery: 0,
    ...extra,
  });
  engines.push(engine);
  return { engine, store, transport: () => made! };
}

async function settle(...engines: Engine[]) {
  for (let i = 0; i < 4; i++) for (const e of engines) await e.idle();
}

const stateOf = (e: Engine) => JSON.stringify(e.state.toJSON().entities);

describe("activity", () => {
  it("lists this member's ops and everyone else's, newest first, and keeps them across a restart", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const store = memoryLocalStore();
    const ana = member(room, hub, ANA, { store });
    const ben = member(room, hub, BEN);
    await ana.engine.start();
    await ben.engine.start();
    ana.engine.record([[P, "rating", 4]]);
    await settle(ana.engine, ben.engine);
    ben.engine.record([[P, "flag", "pick"]]);
    await settle(ana.engine, ben.engine);
    expect(ana.engine.activity().map((a) => [a.by, a.ch])).toEqual([
      [BEN, [[P, "flag", "pick"]]],
      [ANA, [[P, "rating", 4]]],
    ]);
    expect(ana.engine.nameOf(BEN)).toBe("Ben");
    await ana.engine.stop();
    const again = member(room, hub, ANA, { store });
    await again.engine.start();
    expect(again.engine.activity()).toHaveLength(2);
    const [benSeen] = again.engine.view().members;
    expect(benSeen).toMatchObject({ id: BEN, name: "Ben" });
    expect(benSeen.lastChangeAt).not.toBeNull();
  });
});

describe("coming back", () => {
  it("says who changed how many photos while this member was away, and nothing on a first join", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const store = memoryLocalStore();
    const ana = member(room, hub, ANA);
    const ben = member(room, hub, BEN, { store });
    const cy = member(room, hub, CY);
    await ana.engine.start();
    await ben.engine.start();
    await cy.engine.start();
    ana.engine.record([[P, "rating", 4]]);
    await settle(ana.engine, ben.engine, cy.engine);
    expect(ben.engine.caughtUp()).toBeNull();
    await ben.engine.stop();

    ana.engine.record([[P, "rating", 5], [Q, "rating", 2]]);
    cy.engine.record([[Q, "flag", "pick"]]);
    await settle(ana.engine, cy.engine);
    const back = member(room, hub, BEN, { store });
    await back.engine.start();
    expect(back.engine.caughtUp()).toEqual({ authors: [ANA, CY], photos: 2 });

    const again = member(room, hub, BEN, { store });
    await back.engine.stop();
    await again.engine.start();
    expect(again.engine.caughtUp()).toBeNull();
  });
});

describe("leaving", () => {
  it("tells teammates at once, so they see when it left rather than its last heartbeat", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    let now = 1_000_000;
    const ana = member(room, hub, ANA, { now: () => now });
    const ben = member(room, hub, BEN, { now: () => now });
    const heard = () => new Promise((r) => setTimeout(r, 30));
    await ana.engine.start();
    await ben.engine.start();
    await heard();
    await settle(ana.engine, ben.engine);
    expect(ana.engine.view().members[0]).toMatchObject({ id: BEN, fresh: true });
    now += 20_000;
    await ben.engine.stop();
    await heard();
    await settle(ana.engine);
    expect(ana.engine.view().members[0]).toMatchObject({ id: BEN, fresh: false, seenAt: now });
  });
});

describe("quitting", () => {
  it("tells teammates at once as the window closes, with the time it closed", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    let now = 1_000_000;
    const ana = member(room, hub, ANA, { now: () => now });
    const ben = member(room, hub, BEN, { now: () => now });
    const heard = () => new Promise((r) => setTimeout(r, 30));
    await ana.engine.start();
    await ben.engine.start();
    await heard();
    await settle(ana.engine, ben.engine);
    now += 20_000;
    ben.engine.tick();
    await heard();
    ben.engine.leaveNow();
    await heard();
    await settle(ana.engine);
    expect(ana.engine.view().members[0]).toMatchObject({ id: BEN, fresh: false, seenAt: now });
  });

  it("counts a teammate gone once two heartbeats are missed, seen at the last one", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    let now = 1_000_000;
    const ana = member(room, hub, ANA, { now: () => now });
    const ben = member(room, hub, BEN, { now: () => now });
    await ana.engine.start();
    await ben.engine.start();
    await new Promise((r) => setTimeout(r, 30));
    await settle(ana.engine, ben.engine);
    const last = now;
    now += 39_000;
    expect(ana.engine.view().members[0]).toMatchObject({ id: BEN, fresh: true });
    now += 2_000;
    expect(ana.engine.view().members[0]).toMatchObject({ id: BEN, fresh: false, seenAt: last });
  });
});

describe("parcels", () => {
  it("reach only the member they are for, sealed, with who sent them", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const got: [string, FieldValue, string][] = [];
    const ana = member(room, hub, ANA);
    const ben = member(room, hub, BEN, { onParcel: (body, from) => got.push([BEN, body, from]) });
    const cy = member(room, hub, CY, { onParcel: (body, from) => got.push([CY, body, from]) });
    for (const m of [ana, ben, cy]) await m.engine.start();
    await ana.engine.sendParcel(BEN, [{ t: "want", ref: "warm" }, { t: "x" }]);
    await settle(ana.engine, ben.engine, cy.engine);
    expect(got).toEqual([
      [BEN, { t: "want", ref: "warm" }, ANA],
      [BEN, { t: "x" }, ANA],
    ]);
    expect(hub.parcels.every((p) => !p.data.includes("warm"))).toBe(true);
    expect(hub.entries).toHaveLength(0);
  });

  it("turns away a parcel whose sender isn't who carried it, or for someone else", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const got: unknown[] = [];
    const ana = member(room, hub, ANA);
    const ben = member(room, hub, BEN, { onParcel: (body) => got.push(body) });
    await ana.engine.start();
    await ben.engine.start();
    await ana.engine.sendParcel(CY, [{ t: "for cy" }]);
    const sealed = hub.parcels[0].data;
    ben.transport().sink?.parcel?.([{ data: sealed, origin: ANA }]);
    ben.transport().sink?.parcel?.([{ data: "s1.junk.junk", origin: ANA }]);
    await settle(ben.engine);
    expect(got).toEqual([]);
    expect(ben.engine.view().rejected).toBe(1);
  });
});

describe("compaction", () => {
  it("leaves the record a snapshot plus what came after, and a member joining afterwards with the same state", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const ana = member(room, hub, ANA);
    const ben = member(room, hub, BEN);
    await ana.engine.start();
    await ben.engine.start();
    for (let i = 1; i <= 30; i++) {
      ana.engine.record([[P, "rating", i % 6]]);
      ben.engine.record([[Q, `kw/k${i}`, i % 2 === 0]]);
      await settle(ana.engine, ben.engine);
    }
    const before = hub.entries.length;
    expect(await ana.engine.compact()).toBe(true);
    ben.engine.record([[Q, "flag", "pick"]]);
    await settle(ana.engine, ben.engine);
    const kept = hub.entries.filter((e) => e !== null);
    expect(kept.length).toBeLessThan(before / 4);

    const cy = member(room, hub, CY);
    await cy.engine.start();
    await settle(ana.engine, ben.engine, cy.engine);
    expect(stateOf(cy.engine)).toBe(stateOf(ana.engine));
    expect(stateOf(ben.engine)).toBe(stateOf(ana.engine));
    expect(cy.engine.state.value(Q, "flag")).toBe("pick");
  });

  it("keeps a change made while the snapshot was being made", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const ana = member(room, hub, ANA);
    const ben = member(room, hub, BEN);
    await ana.engine.start();
    await ben.engine.start();
    ana.engine.record([[P, "rating", 2]]);
    await settle(ana.engine, ben.engine);
    // Ben's change reaches the medium but not Ana before her snapshot.
    ana.transport().online = false;
    ben.engine.record([[P, "label", "red"]]);
    await settle(ben.engine);
    ana.transport().online = true;
    expect(await ana.engine.compact()).toBe(true);
    await settle(ana.engine, ben.engine);
    const cy = member(room, hub, CY);
    await cy.engine.start();
    await settle(ana.engine, ben.engine, cy.engine);
    expect(cy.engine.state.value(P, "label")).toBe("red");
    expect(cy.engine.state.value(P, "rating")).toBe(2);
  });

  it("lets a member that lost its own record number its next op past the ones compacted away", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const ana = member(room, hub, ANA);
    const ben = member(room, hub, BEN);
    await ana.engine.start();
    await ben.engine.start();
    for (let i = 0; i < 5; i++) {
      ana.engine.record([[P, "rating", i]]);
      await settle(ana.engine, ben.engine);
    }
    await ben.engine.compact();
    await ana.engine.stop();
    const fresh = member(room, hub, ANA);
    await fresh.engine.start();
    fresh.engine.record([[P, "rating", 5]]);
    await settle(fresh.engine, ben.engine);
    expect(ben.engine.state.value(P, "rating")).toBe(5);
  });

  it("waits while a change is held for a clock running ahead, so the held change isn't lost", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const ana = member(room, hub, ANA, { now: () => Date.now() + 60 * 60_000 });
    const ben = member(room, hub, BEN);
    await ana.engine.start();
    await ben.engine.start();
    ana.engine.record([[P, "rating", 3]]);
    await settle(ana.engine, ben.engine);
    expect(ben.engine.view().held).toHaveLength(1);
    expect(await ben.engine.compact()).toBe(false);
  });

  it("splits a snapshot of big values into entries a relay takes", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const ana = member(room, hub, ANA);
    await ana.engine.start();
    for (let i = 0; i < 6; i++) {
      ana.engine.record([[`p:${i}.jpg`, "e/p/masks", "m".repeat(100_000)]]);
      await settle(ana.engine);
    }
    await ana.engine.compact();
    const kept = hub.entries.filter((e) => e !== null);
    expect(kept.length).toBeGreaterThanOrEqual(5);
    for (const e of kept) expect(e.data.length).toBeLessThan(256 * 1024);
  });

  it("compacts by itself once enough of this member's ops have gone out", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const ana = member(room, hub, ANA, { compactEvery: 10 });
    await ana.engine.start();
    for (let i = 0; i < 12; i++) {
      ana.engine.record([[P, "rating", i % 6]]);
      await settle(ana.engine);
    }
    ana.engine.tick();
    await vi.waitFor(() => expect(hub.entries.filter((e) => e !== null).length).toBeLessThan(5));
  });
});
