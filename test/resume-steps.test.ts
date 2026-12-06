// What going back to the room writes into photos' edit histories: a step
// only where the photo's look differs from the room's develop values, named
// for the teammates whose values it brings; never a step of extension values
// the photo already has by default or works out for itself. And what it
// sends: nothing for a photo nobody changed, and a first join's starting
// values as no one's change.

import { afterEach, describe, expect, it } from "vitest";
import { deriveRoom, makeRoomCode, type Room } from "../src/crypto/room";
import { CatalogSync } from "../src/sync/catalog-sync";
import { Engine } from "../src/sync/engine";
import { memoryLocalStore } from "../src/sync/local-store";
import { fakeCatalog, photo, type FakeCatalog } from "./support/fake-catalog";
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
  for (const m of running.splice(0)) {
    m.sync.stop();
    await m.engine.stop();
  }
});

interface JoinOptions {
  autoStage?: boolean;
  /** Joined off the room's branch: sync paused before it begins. */
  paused?: boolean;
}

async function join(room: Room, hub: Hub, id: string, catalog: FakeCatalog, options: JoinOptions = {}): Promise<Member> {
  let sync: CatalogSync | null = null;
  const engine = new Engine({
    room,
    memberId: id,
    name: () => NAMES[id],
    transport: (cursor) => hub.transport(id, cursor),
    store: memoryLocalStore(),
    flushMs: 0,
    compactEvery: 0,
    onApplied: (applied, local) => sync?.applied(applied, local),
    onLoaded: () => sync?.recordOfflineChanges(),
  });
  sync = new CatalogSync({
    catalog,
    engine,
    stepLabel: (authors) => `Studio Collab: ${authors.map((a) => NAMES[a]).join(" and ") || "the team"}`,
    autoStage: () => options.autoStage ?? false,
    settleMs: 0,
  });
  if (options.paused) sync.pause();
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

const shoot = () => [photo("1", "Day 1/IMG_0001.CR3"), photo("2", "Day 1/IMG_0002.CR3")];

/** An extension value the photo shows by default, and one its extension
 *  works out for each photo (UniformDeclaration.computed). */
const LENS = "lens.distortion";
const AUTO_RADIUS = "sharpen.autoRadius";

function knowsParams(m: Member): void {
  m.catalog.bagDefault = (key) => (key === LENS ? 0 : key === AUTO_RADIUS ? 1 : undefined);
  m.catalog.isComputed = (key) => key === AUTO_RADIUS;
}

/** The step core's switch back to main adds: the photo's look as the commit
 *  holds it, with a default value filled in and its computed value kept. */
function fillIn(m: Member, id: string): void {
  knowsParams(m);
  m.catalog.edit(id, {}, { [LENS]: 0, [AUTO_RADIUS]: 1.37 });
  const held = m.catalog.edits.get(id);
  if (held) held.stack[held.currentIndex].label = "Switch to main";
}

/** Core's switch to a commit that holds no edit for the photo: its cursor
 *  goes back to Original, every step kept for redo. */
function toOriginal(m: Member, id: string): void {
  const held = m.catalog.edits.get(id);
  if (held) m.catalog.edits.set(id, { ...held, currentIndex: 0 });
}

const ownOps = (m: Member) => m.engine.activity().filter((e) => e.by === m.id).length;
const labels = (m: Member, id: string) => m.catalog.edits.get(id)?.stack.map((s) => s.label) ?? [];

async function three() {
  const room = await deriveRoom(makeRoomCode());
  const hub = new Hub();
  const ana = await join(room, hub, ANA, fakeCatalog(shoot()));
  const ben = await join(room, hub, BEN, fakeCatalog(shoot()));
  const cara = await join(room, hub, CARA, fakeCatalog(shoot()));
  return { ana, ben, cara };
}

describe("going back to the room", () => {
  it("writes no step on a photo whose room values didn't change meanwhile", async () => {
    const { ana, ben, cara } = await three();
    ben.catalog.edit("1", { exposure: 1 });
    await ben.sync.recordEdit("1");
    await settle(ana, ben, cara);
    expect(labels(ana, "1")).toEqual(["Original", "Studio Collab: Ben"]);

    ana.sync.pause();
    // The switch back writes the room's branch as last committed here, which
    // a write-back may fill out its own way.
    fillIn(ana, "1");
    await ana.sync.resume();
    await settle(ana, ben, cara);
    expect(labels(ana, "1")).toEqual(["Original", "Studio Collab: Ben", "Switch to main"]);
  });

  it("names the step for the teammate who changed that photo, not whoever changed something last", async () => {
    const { ana, ben, cara } = await three();
    ana.sync.pause();
    cara.catalog.edit("2", { contrast: 30 });
    await cara.sync.recordEdit("2");
    await settle(ana, ben, cara);
    ben.catalog.change("1", { rating: 4 });
    await settle(ana, ben, cara);
    await ana.sync.resume();
    await settle(ana, ben, cara);
    expect(labels(ana, "2")).toEqual(["Original", "Studio Collab: Cara"]);
    expect(labels(ana, "1")).toEqual([]);
  });

  it("applies a teammate's edit that was waiting for the photo to be left when the pause came", async () => {
    const { ana, ben } = await three();
    ana.catalog.editing = "1";
    ben.catalog.edit("1", { exposure: 1 });
    await ben.sync.recordEdit("1");
    await settle(ana, ben);
    expect(ana.sync.deferred.has("1")).toBe(true);
    ana.sync.pause();
    ana.catalog.editing = null;
    await ana.sync.resume();
    await settle(ana, ben);
    expect(labels(ana, "1")).toEqual(["Original", "Studio Collab: Ben"]);
  });
});

describe("extension values", () => {
  it("writes no step for values a photo already has by default, here or on resuming", async () => {
    const { ana, ben } = await three();
    ana.catalog.bagDefault = (key) => (key === "vignette.amount" ? 0 : undefined);
    ben.catalog.edit("1", {}, { "vignette.amount": 0 });
    await ben.sync.recordEdit("1");
    await settle(ana, ben);
    expect(ana.catalog.edits.has("1")).toBe(false);

    ana.sync.pause();
    await ana.sync.resume();
    await settle(ana, ben);
    expect(ana.catalog.edits.has("1")).toBe(false);

    ben.catalog.edit("1", {}, { "vignette.amount": 0.4 });
    await ben.sync.recordEdit("1");
    await settle(ana, ben);
    expect(ana.catalog.current("1")?.paramBag).toEqual({ "vignette.amount": 0.4 });
  });
});

describe("coming back after trying a branch", () => {
  it("sends nothing for photos nobody changed meanwhile, whatever the switch back filled in", async () => {
    const { ana, ben, cara } = await three();
    ben.catalog.edit("1", { exposure: 1 });
    await ben.sync.recordEdit("1");
    ben.catalog.edit("2", { contrast: 20 });
    await ben.sync.recordEdit("2");
    await settle(ana, ben, cara);
    const before = ownOps(ana);

    ana.sync.pause();
    fillIn(ana, "1");
    fillIn(ana, "2");
    const back = ana.sync.resume();
    // The switch's own stores arrive while the room's values are still being
    // written, and again once Develop shows the photo.
    await ana.sync.recordEdit("1");
    await back;
    await ana.sync.recordEdit("2");
    ana.catalog.edit("2", {}, { [AUTO_RADIUS]: 1.5 });
    await ana.sync.recordEdit("2");
    await settle(ana, ben, cara);

    expect(ownOps(ana)).toBe(before);
    expect(labels(ben, "1")).toEqual(["Original", "Edit"]);
    expect(labels(cara, "1")).toEqual(["Original", "Studio Collab: Ben"]);
    expect(labels(cara, "2")).toEqual(["Original", "Studio Collab: Ben"]);
  });

  it("never applies a teammate's computed values, which each computer works out itself", async () => {
    const { ana, ben } = await three();
    knowsParams(ben);
    ana.catalog.edit("1", {}, { [AUTO_RADIUS]: 2.4 });
    await ana.sync.recordEdit("1");
    await settle(ana, ben);
    expect(ben.catalog.edits.has("1")).toBe(false);
  });

  it("names only teammates in the step, never the person whose computer it is", async () => {
    const { ana, ben } = await three();
    ben.catalog.edit("1", { exposure: 1 });
    await ben.sync.recordEdit("1");
    await settle(ana, ben);
    ben.sync.pause();
    toOriginal(ben, "1");
    ana.catalog.edit("1", { contrast: 30 });
    await ana.sync.recordEdit("1");
    await settle(ana, ben);
    await ben.sync.resume();
    await settle(ana, ben);
    expect(labels(ben, "1").at(-1)).toBe("Studio Collab: Ana");
    expect(ben.catalog.current("1")?.params).toMatchObject({ exposure: 1, contrast: 30 });
  });
});

describe("coming back after another program moved the history", () => {
  it("puts the room's edits back on every photo the switch took to Original, the open one too, sending nothing", async () => {
    const { ana, ben, cara } = await three();
    ana.catalog.edit("1", { exposure: 1 });
    await ana.sync.recordEdit("1");
    cara.catalog.edit("2", { contrast: 20 });
    await cara.sync.recordEdit("2");
    await settle(ana, ben, cara);
    const before = ownOps(cara);

    cara.sync.pause();
    cara.catalog.editing = "2";
    toOriginal(cara, "1");
    toOriginal(cara, "2");
    await cara.sync.resume();
    await settle(ana, ben, cara);

    expect(cara.catalog.current("1")?.params).toMatchObject({ exposure: 1 });
    expect(cara.catalog.current("2")?.params).toMatchObject({ contrast: 20 });
    expect(cara.sync.deferred.size).toBe(0);
    expect(labels(cara, "1").at(-1)).toBe("Studio Collab: Ana");
    expect(labels(cara, "2").at(-1)).toBe("Studio Collab: the team");
    expect(ownOps(cara)).toBe(before);
    expect(labels(ana, "1")).toEqual(["Original", "Edit"]);
  });
});

describe("the first member back to the room after joining off it", () => {
  it("sends the starting values as no one's change: no activity line and no stage moves", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const start = () => [photo("1", "Day 1/IMG_0001.CR3", { rating: 2 }), photo("2", "Day 1/IMG_0002.CR3", { rating: 4 })];
    const ana = await join(room, hub, ANA, fakeCatalog(start()), { autoStage: true, paused: true });
    const ben = await join(room, hub, BEN, fakeCatalog(start()), { autoStage: true, paused: true });
    const cara = await join(room, hub, CARA, fakeCatalog(start()), { autoStage: true, paused: true });
    await cara.sync.resume();
    await settle(ana, ben, cara);
    await ana.sync.resume();
    await settle(ana, ben, cara);

    for (const m of [ana, ben, cara]) {
      expect(m.engine.activity()).toEqual([]);
      expect(m.sync.stageOf("1")).toBe("shot");
      expect(m.sync.stageOf("2")).toBe("shot");
    }
    expect(ben.sync.value("1", "rating")).toBe(2);
    expect(ana.catalog.writes).toEqual([]);
  });
});
