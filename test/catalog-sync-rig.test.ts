// What a three-machine run of real apps found in CatalogSync: a teammate's
// first edit stored the way core stores an edit, a member coming back to a
// shared catalogue that already holds the team's changes, changes to a photo
// found by its fingerprint coming back from the member it reached, and a
// photo opened in Develop sending its received edit as the opener's own.

import { afterEach, describe, expect, it } from "vitest";
import { deriveRoom, makeRoomCode, type Room } from "../src/crypto/room";
import { CatalogSync } from "../src/sync/catalog-sync";
import { Engine } from "../src/sync/engine";
import { memoryLocalStore, type LocalStore } from "../src/sync/local-store";
import { BASE_PARAMS, fakeCatalog, photo, type FakeCatalog } from "./support/fake-catalog";
import { Hub } from "./support/hub";

const ANA = "aaaaaaaaaaaaaaaa";
const BEN = "bbbbbbbbbbbbbbbb";
const CARA = "cccccccccccccccc";
const NAMES: Record<string, string> = { [ANA]: "Ana", [BEN]: "Ben", [CARA]: "Cara" };

interface Member {
  id: string;
  engine: Engine;
  sync: CatalogSync;
  catalog: FakeCatalog;
}

const running: Member[] = [];
afterEach(async () => {
  for (const m of running.splice(0)) await quit(m);
});

async function quit(m: Member): Promise<void> {
  const at = running.indexOf(m);
  if (at >= 0) running.splice(at, 1);
  m.sync.stop();
  await m.engine.stop();
}

async function join(room: Room, hub: Hub, id: string, catalog: FakeCatalog, store: LocalStore = memoryLocalStore()): Promise<Member> {
  let sync: CatalogSync | null = null;
  const engine = new Engine({
    room,
    memberId: id,
    name: () => NAMES[id],
    transport: (cursor) => hub.transport(id, cursor),
    store,
    flushMs: 0,
    compactEvery: 0,
    onApplied: (applied, local) => sync?.applied(applied, local),
    onLoaded: () => sync?.recordOfflineChanges(),
  });
  sync = new CatalogSync({ catalog, engine, stepLabel: () => "Studio Collab", autoStage: () => true, settleMs: 0 });
  await engine.start();
  await sync.begin();
  const m = { id, engine, sync, catalog };
  running.push(m);
  return m;
}

async function settle(...members: Member[]) {
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 5));
    for (const m of members) {
      m.sync.settle();
      await m.engine.idle();
    }
  }
}

/** The ops `m` made itself, as its feed lists them. */
const ownOps = (m: Member) => m.engine.activity().filter((e) => e.by === m.id).length;

const shoot = () => [photo("1", "Day 1/IMG_0001.CR3"), photo("2", "Day 1/IMG_0002.CR3")];

describe("a teammate's first edit of a photo never edited here", () => {
  it("is stored as core stores an edit: the as-shot Original, then the edit, with the photo counted as edited", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const ana = await join(room, hub, ANA, fakeCatalog(shoot()));
    const ben = await join(room, hub, BEN, fakeCatalog(shoot()));
    ana.catalog.edit("1", { exposure: 1.5 });
    await ana.sync.recordEdit("1");
    await settle(ana, ben);
    await new Promise((r) => setTimeout(r, 10));
    const stored = ben.catalog.edits.get("1");
    expect(stored?.stack.map((s) => s.label)).toEqual(["Original", "Studio Collab"]);
    expect(stored?.stack[0].params).toEqual(BASE_PARAMS);
    expect(stored?.stack[0].paramBag).toEqual({});
    expect(stored?.currentIndex).toBe(1);
    expect(stored?.stack[1].params.exposure).toBe(1.5);
    expect(ben.catalog.editedAt?.("1")).toBeTypeOf("number");
  });
});

describe("a 1.0 member's first edit of a photo never edited here", () => {
  /** A 1.0 member: its edits reach the room as 1.0 sends them, every develop
   *  value of the step at once where the room holds none for the photo. */
  async function withOld() {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const cara = await join(room, hub, CARA, fakeCatalog(shoot()));
    const old = new Engine({
      room,
      memberId: BEN,
      name: () => "Ben",
      transport: (cursor) => hub.transport(BEN, cursor),
      store: memoryLocalStore(),
      flushMs: 0,
      compactEvery: 0,
      appVersion: "1.0.2",
    });
    await old.start();
    const key = "p:Day 1/IMG_0001.CR3";
    const whole = (params: Record<string, number>): [string, string, number | string][] => [
      ...Object.entries({ ...BASE_PARAMS, ...params }).map(([k, v]): [string, string, number] => [key, `e/p/${k}`, v]),
      [key, "stage", "edited"],
    ];
    const settleAll = async () => {
      for (let i = 0; i < 6; i++) {
        await new Promise((r) => setTimeout(r, 5));
        await old.idle();
        await settle(cara);
      }
    };
    return { cara, old, key, whole, settleAll };
  }

  it("is stored as an edit: the as-shot Original, then the edit", async () => {
    const { cara, old, whole, settleAll } = await withOld();
    old.record(whole({ exposure: 1 }));
    await settleAll();
    expect(cara.catalog.edits.get("1")?.stack.map((s) => [s.label, s.params.exposure])).toEqual([
      ["Original", 0],
      ["Studio Collab", 1],
    ]);
    expect(cara.catalog.editedAt?.("1")).toBeTypeOf("number");
    await old.stop();
  });

  it("lands with the change after the defaults 1.0 sends when Develop opens the photo", async () => {
    const { cara, old, key, whole, settleAll } = await withOld();
    old.record(whole({}));
    await settleAll();
    expect(cara.catalog.edits.has("1")).toBe(false);
    old.record([[key, "e/p/exposure", 1]]);
    await settleAll();
    expect(cara.catalog.current("1")?.params.exposure).toBe(1);
    expect(cara.catalog.editedAt?.("1")).toBeTypeOf("number");
    await old.stop();
  });

  it("waits while the photo is open in Develop here, and lands once it is left", async () => {
    const { cara, old, whole, settleAll } = await withOld();
    cara.catalog.editing = "1";
    cara.catalog.open("1");
    old.record(whole({ exposure: 1 }));
    await settleAll();
    expect(cara.sync.deferred.has("1")).toBe(true);
    expect(cara.catalog.current("1")?.label).toBe("Original");
    cara.catalog.editing = null;
    cara.sync.flushDeferred();
    await settleAll();
    expect(cara.catalog.edits.get("1")?.stack.map((s) => s.label)).toEqual(["Original", "Studio Collab"]);
    await old.stop();
  });
});

describe("a member coming back to a shared catalogue", () => {
  it("doesn't send the team's changes another computer already wrote into it as her own", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const store = memoryLocalStore();
    const shared = fakeCatalog(shoot());
    const ana = await join(room, hub, ANA, fakeCatalog(shoot()));
    const cara = await join(room, hub, CARA, shared, store);
    await settle(ana, cara);
    await quit(cara);

    ana.catalog.change("1", { colorLabel: "green", keywords: ["bride"] });
    ana.catalog.change("2", { colorLabel: "green", rating: 3 });
    await settle(ana);
    // Ana's app writes the shared catalogue file Cara's app opens.
    shared.change("1", { colorLabel: "green", keywords: ["bride"] });
    shared.change("2", { colorLabel: "green", rating: 3 });

    const back = await join(room, hub, CARA, shared, store);
    await settle(ana, back);
    expect(ownOps(back)).toBe(0);
    expect(back.engine.activity().every((e) => e.by === ANA)).toBe(true);
  });

  it("still sends what she changed while away that the room doesn't hold", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const store = memoryLocalStore();
    const shared = fakeCatalog(shoot());
    const ana = await join(room, hub, ANA, fakeCatalog(shoot()));
    const cara = await join(room, hub, CARA, shared, store);
    await settle(ana, cara);
    await quit(cara);

    ana.catalog.change("1", { colorLabel: "green" });
    await settle(ana);
    shared.change("1", { colorLabel: "green" });
    shared.change("2", { rating: 5 });

    const back = await join(room, hub, CARA, shared, store);
    await settle(ana, back);
    expect(ana.catalog.get("2").rating).toBe(5);
    const mine = back.engine.activity().filter((e) => e.by === CARA);
    expect(mine.flatMap((e) => e.ch.map(([, field]) => field))).toEqual(["rating", "stage"]);
  });
});

describe("a member coming back with her own catalogue", () => {
  it("takes what the team changed meanwhile while sending what she changed, never her older values", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const store = memoryLocalStore();
    const own = fakeCatalog(shoot());
    const ana = await join(room, hub, ANA, fakeCatalog(shoot()));
    const cara = await join(room, hub, CARA, own, store);
    await settle(ana, cara);
    await quit(cara);

    ana.catalog.change("1", { rating: 4 });
    await settle(ana);
    own.change("2", { rating: 2 });

    const back = await join(room, hub, CARA, own, store);
    await settle(ana, back);
    expect(own.get("1").rating).toBe(4);
    expect(ana.catalog.get("1").rating).toBe(4);
    expect(ana.catalog.get("2").rating).toBe(2);
  });
});

describe("a photo found by its fingerprint at another folder level", () => {
  async function relinked() {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const atShoot = photo("a", "Wedding/Day 1/IMG_0001.CR3", { filename: "IMG_0001.CR3", fileSize: 31_457_280 });
    const atDay = photo("b", "Day 1/IMG_0001.CR3", { filename: "IMG_0001.CR3", fileSize: 31_457_280 });
    atDay.exif = atShoot.exif;
    const ana = await join(room, hub, ANA, fakeCatalog([atShoot]));
    const ben = await join(room, hub, BEN, fakeCatalog([atDay]));
    return { ana, ben };
  }

  it("takes a teammate's change without sending it back", async () => {
    const { ana, ben } = await relinked();
    ana.catalog.change("a", { rating: 4, keywords: ["bride"] });
    await settle(ana, ben);
    expect(ben.catalog.get("b")).toMatchObject({ rating: 4, keywords: ["bride"] });
    expect(ownOps(ben)).toBe(0);
  });

  it("takes a teammate's later change over one made here earlier", async () => {
    const { ana, ben } = await relinked();
    ben.catalog.change("b", { rating: 2 });
    await settle(ana, ben);
    expect(ana.catalog.get("a").rating).toBe(2);
    ana.catalog.change("a", { rating: 5 });
    await settle(ana, ben);
    expect(ben.catalog.get("b").rating).toBe(5);
    expect(ana.catalog.get("a").rating).toBe(5);
    expect(ownOps(ana)).toBe(1);
  });

  it("takes a teammate's edit without sending it back when it is stored", async () => {
    const { ana, ben } = await relinked();
    ana.catalog.edit("a", { exposure: 1 });
    await ana.sync.recordEdit("a");
    await settle(ana, ben);
    await new Promise((r) => setTimeout(r, 10));
    expect(ben.catalog.current("b")?.params.exposure).toBe(1);
    await ben.sync.recordEdit("b");
    await settle(ana, ben);
    expect(ownOps(ben)).toBe(0);
  });
});

describe("opening a photo that holds a teammate's edit", () => {
  it("sends nothing when Develop stores the step it was given again, filled out its own way", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const ana = await join(room, hub, ANA, fakeCatalog(shoot()));
    const ben = await join(room, hub, BEN, fakeCatalog(shoot()));
    ben.catalog.edit("1", { exposure: 0.7 });
    await ben.sync.recordEdit("1");
    await settle(ana, ben);
    await new Promise((r) => setTimeout(r, 10));
    const held = ana.catalog.edits.get("1");
    if (!held) throw new Error("no edit");
    held.stack[held.currentIndex].params = { ...held.stack[held.currentIndex].params, highlights: 0 };
    ana.catalog.edits.set("1", held);
    await ana.sync.recordEdit("1");
    await settle(ana, ben);
    expect(ownOps(ana)).toBe(0);
  });

  it("sends nothing when Develop stores its history again, after a restart, keys in another order", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const store = memoryLocalStore();
    const anaCatalog = fakeCatalog(shoot());
    const ana = await join(room, hub, ANA, anaCatalog, store);
    const ben = await join(room, hub, BEN, fakeCatalog(shoot()));
    ben.catalog.edit("1", { exposure: 0.7 }, { "vignette.shape": { roundness: 20, feather: 50 } });
    await ben.sync.recordEdit("1");
    await settle(ana, ben);
    await new Promise((r) => setTimeout(r, 10));
    expect(anaCatalog.current("1")?.params.exposure).toBe(0.7);
    await quit(ana);

    const back = await join(room, hub, ANA, anaCatalog, store);
    await settle(back, ben);
    const held = anaCatalog.edits.get("1");
    if (!held) throw new Error("no edit");
    const top = held.stack[held.currentIndex];
    top.paramBag = { "vignette.shape": { feather: 50, roundness: 20 } };
    anaCatalog.edits.set("1", held);
    await back.sync.recordEdit("1");
    await settle(back, ben);
    expect(ownOps(back)).toBe(0);
    expect(ben.engine.activity().filter((e) => e.by === ANA)).toEqual([]);
  });
});
