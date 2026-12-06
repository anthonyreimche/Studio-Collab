// CatalogSync's 1.1 parts: a teammate's changes written as one undo step,
// sync paused while this member is on a side branch of the project history
// (the room's values win when it comes back), and room-only fields (an
// assignee, review notes) recorded for photos and read across relinks.

import { afterEach, describe, expect, it } from "vitest";
import { deriveRoom, makeRoomCode, type Room } from "../src/crypto/room";
import { CatalogSync } from "../src/sync/catalog-sync";
import { Engine } from "../src/sync/engine";
import { memoryLocalStore } from "../src/sync/local-store";
import { fakeCatalog, photo, type FakeCatalog } from "./support/fake-catalog";
import { Hub } from "./support/hub";

const ANA = "aaaaaaaaaaaaaaaa";
const BEN = "bbbbbbbbbbbbbbbb";

interface Member {
  engine: Engine;
  sync: CatalogSync;
  catalog: FakeCatalog;
}

const running: Member[] = [];
afterEach(async () => {
  for (const m of running.splice(0)) {
    m.sync.stop();
    await m.engine.stop();
  }
});

async function join(
  room: Room,
  hub: Hub,
  id: string,
  catalog: FakeCatalog,
  before?: (sync: CatalogSync) => void,
  settleMs = 0,
  store = memoryLocalStore(),
): Promise<Member> {
  let sync: CatalogSync | null = null;
  const engine = new Engine({
    room,
    memberId: id,
    name: () => (id === ANA ? "Ana" : "Ben"),
    transport: (cursor) => hub.transport(id, cursor),
    store,
    flushMs: 0,
    compactEvery: 0,
    onApplied: (applied, local) => sync?.applied(applied, local),
    onLoaded: () => sync?.recordOfflineChanges(),
  });
  sync = new CatalogSync({
    catalog,
    engine,
    stepLabel: () => "Studio Collab",
    undoLabel: (authors) => `${authors.map((a) => engine.nameOf(a)).join(" and ")}'s changes`,
    autoStage: () => false,
    settleMs,
  });
  before?.(sync);
  await engine.start();
  await sync.begin();
  const m = { engine, sync, catalog };
  running.push(m);
  return m;
}

async function settle(...members: Member[]) {
  for (let i = 0; i < 4; i++) {
    await new Promise((r) => setTimeout(r, 5));
    for (const m of members) {
      m.sync.settle();
      await m.engine.idle();
    }
  }
}

const shoot = () => [photo("1", "Day 1/IMG_0001.CR3"), photo("2", "Day 1/IMG_0002.CR3")];

describe("undo of a teammate's changes", () => {
  it("writes what one batch from the room brought as one undo step named for its author", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const ana = await join(room, hub, ANA, fakeCatalog(shoot()));
    const benCatalog = fakeCatalog(shoot());
    const groups: { label: string; writes: string[] }[] = [];
    benCatalog.groupUndo = async (label, run) => {
      const from = benCatalog.writes.length;
      const result = await run();
      groups.push({ label, writes: benCatalog.writes.slice(from) });
      return result;
    };
    const ben = await join(room, hub, BEN, benCatalog);
    ana.catalog.change("1", { rating: 4, flag: "pick" });
    ana.catalog.change("2", { colorLabel: "red" });
    await settle(ana, ben);
    expect(groups).toHaveLength(1);
    expect(groups[0].label).toBe("Ana's changes");
    expect([...groups[0].writes].sort()).toEqual(["flag 1 pick", "label 2 red", "rating 1 4"]);
  });
});

describe("pausing on a side branch", () => {
  it("neither sends nor writes while paused, and on resuming the room's values win", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const ana = await join(room, hub, ANA, fakeCatalog(shoot()));
    const ben = await join(room, hub, BEN, fakeCatalog(shoot()));
    ana.catalog.change("1", { rating: 3 });
    await settle(ana, ben);
    expect(ben.catalog.get("1").rating).toBe(3);

    ben.sync.pause();
    // A switch to a branch writes its look into Ben's catalogue.
    ben.catalog.change("1", { rating: 1, keywords: ["experiment"] });
    ben.catalog.edit("2", { exposure: 2 });
    await ben.sync.recordEdit("2");
    ana.catalog.change("1", { rating: 4 });
    ana.catalog.change("2", { flag: "pick" });
    await settle(ana, ben);
    expect(ana.catalog.get("1").keywords).toEqual([]);
    expect(ana.catalog.edits.has("2")).toBe(false);
    expect(ben.catalog.get("1").rating).toBe(1);
    expect(ben.catalog.get("2").flag).toBe("none");
    expect(ben.sync.isPaused()).toBe(true);

    // The switch back writes the trunk's last commit, older than the room.
    ben.catalog.change("1", { rating: 3, keywords: [] });
    ben.catalog.edits.delete("2");
    await ben.sync.resume();
    await settle(ana, ben);
    expect(ben.catalog.get("1").rating).toBe(4);
    expect(ben.catalog.get("2").flag).toBe("pick");
    expect(ana.catalog.get("1").rating).toBe(4);
    expect(ana.catalog.edits.has("2")).toBe(false);
    expect(ben.sync.isPaused()).toBe(false);
  });

  it("starts paused when the member is on a side branch at launch, and sends nothing until it leaves", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const ana = await join(room, hub, ANA, fakeCatalog(shoot()));
    ana.catalog.change("1", { rating: 5 });
    await settle(ana);
    const ben = await join(room, hub, BEN, fakeCatalog([photo("1", "Day 1/IMG_0001.CR3", { rating: 2 }), shoot()[1]]), (s) =>
      s.pause(),
    );
    await settle(ana, ben);
    expect(ben.catalog.get("1").rating).toBe(2);
    expect(ana.catalog.get("1").rating).toBe(5);
    await ben.sync.resume();
    await settle(ana, ben);
    expect(ben.catalog.get("1").rating).toBe(5);
  });
});

describe("pausing, the edges", () => {
  it("sends a change made just before the pause rather than dropping it", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const ana = await join(room, hub, ANA, fakeCatalog(shoot()));
    const ben = await join(room, hub, BEN, fakeCatalog(shoot()), undefined, 200);
    ben.catalog.change("1", { rating: 2 });
    ben.sync.pause();
    await settle(ana, ben);
    expect(ana.catalog.get("1").rating).toBe(2);
  });

  it("records no offline changes when it starts paused", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const store = memoryLocalStore();
    const ana = await join(room, hub, ANA, fakeCatalog(shoot()));
    const ben = await join(room, hub, BEN, fakeCatalog(shoot()), undefined, 0, store);
    await settle(ana, ben);
    ben.sync.stop();
    await ben.engine.stop();
    running.splice(running.indexOf(ben), 1);
    // Closed on a side branch: its look is in the catalogue at the next start.
    const branchLook = fakeCatalog([photo("1", "Day 1/IMG_0001.CR3", { rating: 1 }), shoot()[1]]);
    await join(room, hub, BEN, branchLook, (s) => s.pause(), 0, store);
    await settle(ana);
    expect(ana.catalog.get("1").rating).toBe(0);
  });

  it("writes the room's values on resuming without making them an undo step", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const ana = await join(room, hub, ANA, fakeCatalog(shoot()));
    const benCatalog = fakeCatalog(shoot());
    const groups: string[] = [];
    benCatalog.groupUndo = async (label, run) => {
      groups.push(label);
      return run();
    };
    const ben = await join(room, hub, BEN, benCatalog);
    ben.sync.pause();
    ana.catalog.change("1", { rating: 4 });
    await settle(ana, ben);
    await ben.sync.resume();
    await settle(ana, ben);
    expect(ben.catalog.get("1").rating).toBe(4);
    expect(groups).toEqual([]);
  });
});

describe("a photo opened and left without an edit", () => {
  it("sends nothing and doesn't move the stage", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const ana = await join(room, hub, ANA, fakeCatalog(shoot()));
    const ben = await join(room, hub, BEN, fakeCatalog(shoot()));
    ana.catalog.open("1");
    await ana.sync.recordEdit("1");
    await settle(ana, ben);
    expect(Object.keys(ben.engine.state.fields("p:Day 1/IMG_0001.CR3"))).toEqual([]);
    expect(ben.catalog.edits.has("1")).toBe(false);

    ana.catalog.edit("1", { exposure: 1.5 });
    await ana.sync.recordEdit("1");
    await settle(ana, ben);
    expect(ben.catalog.current("1")?.params.exposure).toBe(1.5);
  });
});

describe("room-only fields", () => {
  it("records fields for photos by their keys with their fingerprints, and reads them across a relink", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const ana = await join(room, hub, ANA, fakeCatalog(shoot()));
    const deeper = [photo("9", "IMG_0001.CR3", { fileSize: shoot()[0].fileSize, exif: shoot()[0].exif })];
    const ben = await join(room, hub, BEN, fakeCatalog(deeper));
    ana.sync.recordFor(["1"], (key) => [[key, "assignee", BEN]]);
    await settle(ana, ben);
    expect(ben.sync.photoFields("9", "assignee")).toEqual({ assignee: BEN });
    expect(ben.sync.value("9", "assignee")).toBe(BEN);
    expect(ana.catalog.writes).toEqual([]);
    expect(ben.catalog.writes).toEqual([]);
  });
});
