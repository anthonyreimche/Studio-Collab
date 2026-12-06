// Project-history branches shared through the room: a teammate shares one,
// another fetches it (only the commits it lacks, in parts, from the owner
// alone), tries it on a branch of its own with sync paused, goes back to the
// room, and the lead merges it.

import { afterEach, describe, expect, it } from "vitest";
import { deriveRoom, makeRoomCode, openEntry, type Room } from "../src/crypto/room";
import { readPayload } from "../src/sync/payload";
import { BranchShare } from "../src/git/branches";
import { packParcels } from "../src/git/packs";
import { Engine } from "../src/sync/engine";
import { memoryLocalStore } from "../src/sync/local-store";
import type { FieldValue } from "../src/sync/state";
import { pausedLine } from "../src/ui/format";
import { FakeGit } from "./support/fake-git";
import { Hub } from "./support/hub";

const ANA = "aaaaaaaaaaaaaaaa";
const BEN = "bbbbbbbbbbbbbbbb";
const CY = "cccccccccccccccc";

interface Member {
  engine: Engine;
  git: FakeGit;
  share: BranchShare;
  events: string[];
  trunk: { value: string };
}

const running: Member[] = [];
afterEach(async () => {
  for (const m of running.splice(0)) {
    m.share.stop();
    await m.engine.stop();
  }
});

async function member(
  room: Room,
  hub: Hub,
  id: string,
  git: FakeGit,
  extra: { trunk?: string; askTimeoutMs?: number; headPollMs?: number; founding?: boolean } = {},
): Promise<Member> {
  let share: BranchShare | null = null;
  const events: string[] = [];
  const trunk = { value: extra.trunk ?? "" };
  const engine = new Engine({
    room,
    memberId: id,
    name: () => (id === ANA ? "Ana" : "Ben"),
    transport: (cursor) => hub.transport(id, cursor),
    store: memoryLocalStore(),
    flushMs: 0,
    compactEvery: 0,
    onParcel: (body: FieldValue, from: string) => share?.onParcel(body, from),
  });
  share = new BranchShare({
    git,
    engine,
    trunk: { get: () => trunk.value, set: (name) => void (trunk.value = name) },
    pause: () => void events.push("pause"),
    resume: async () => void events.push("resume"),
    onChange: () => {},
    askTimeoutMs: extra.askTimeoutMs,
    headPollMs: extra.headPollMs,
    founding: extra.founding,
  });
  await share.prepare();
  events.push("engine started");
  await engine.start();
  await share.start();
  const m = { engine, git, share, events, trunk };
  running.push(m);
  return m;
}

async function settle(...members: Member[]) {
  for (let i = 0; i < 6; i++) {
    for (const m of members) {
      await m.engine.idle();
      await m.share.idle();
    }
    await new Promise((r) => setTimeout(r, 1));
  }
}

async function twoMembers() {
  const room = await deriveRoom(makeRoomCode());
  const hub = new Hub();
  const anaGit = new FakeGit();
  const benGit = new FakeGit(anaGit);
  const ana = await member(room, hub, ANA, anaGit);
  const ben = await member(room, hub, BEN, benGit);
  return { hub, ana, ben };
}

async function anaShares(ana: Member, ben: Member, commits = 3) {
  await ana.git.branches.create("warm");
  for (let i = 0; i < commits; i++) ana.git.addCommit("warm");
  const { id } = await ana.share.share("warm");
  await settle(ana, ben);
  return id;
}

describe("BranchShare", () => {
  it("follows main, the branch every history starts on, where the room names no other", async () => {
    const { ana } = await twoMembers();
    expect(ana.share.view().trunk).toBe("main");
    expect(ana.share.view().paused).toBe(false);
  });

  it("never takes the branch a member joins on for the room's: off it, sync pauses, and Back to the room goes to the room's", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    await member(room, hub, ANA, new FakeGit(), { founding: true });
    const git = new FakeGit();
    await git.branches.create("side");
    git.branch = "side";
    const ben = await member(room, hub, BEN, git);
    await settle(ben);
    expect(ben.events.slice(0, 2)).toEqual(["pause", "engine started"]);
    expect(ben.share.view()).toMatchObject({ trunk: "main", branch: "side", paused: true, pausedBy: "launch" });
    expect(ben.trunk.value).toBe("");
    await ben.share.backToRoom();
    await settle(ben);
    expect(git.calls.at(-1)).toBe("switch main");
    expect(ben.share.view()).toMatchObject({ trunk: "main", paused: false });
    expect(ben.events.at(-1)).toBe("resume");
  });

  it("starts a room on main even when its maker is on another branch, and pauses the maker there", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const git = new FakeGit();
    await git.branches.create("side");
    git.branch = "side";
    const ana = await member(room, hub, ANA, git, { founding: true });
    await settle(ana);
    expect(ana.share.view()).toMatchObject({ trunk: "main", paused: true, pausedBy: "launch" });
  });

  it("follows the branch the room's maker named, where its history has no main", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const anaGit = new FakeGit();
    anaGit.refs.set("studio", anaGit.refs.get("main")!);
    anaGit.refs.delete("main");
    anaGit.branch = "studio";
    const ana = await member(room, hub, ANA, anaGit, { founding: true });
    const benGit = new FakeGit();
    benGit.refs.set("studio", benGit.refs.get("main")!);
    const ben = await member(room, hub, BEN, benGit);
    await settle(ana, ben);
    expect(ana.share.view()).toMatchObject({ trunk: "studio", paused: false });
    expect(ben.share.view()).toMatchObject({ trunk: "studio", branch: "main", paused: true });
  });

  it("shares a branch with the room: teammates see its name, owner and head", async () => {
    const { ana, ben } = await twoMembers();
    await anaShares(ana, ben);
    const [shared] = ben.share.view().shared;
    expect(shared).toMatchObject({ name: "warm", owner: ANA, ownerName: "Ana", head: ana.git.refs.get("warm"), mine: false, have: false });
    expect(ana.share.view().shared[0]).toMatchObject({ mine: true, have: true });
  });

  it("fetches a shared branch from its owner, only the commits it lacks, in parts a message takes", async () => {
    const { hub, ana, ben } = await twoMembers();
    const id = await anaShares(ana, ben, 4);
    await ben.share.fetch(id);
    await settle(ana, ben);
    expect(ana.git.packs).toEqual([{ ref: "warm", have: [ben.git.refs.get("main")], commits: 4 }]);
    expect(ben.git.calls).toContain(`unpack ${ANA}/warm`);
    expect(ben.share.view().shared[0]).toMatchObject({ have: true, state: "idle" });
    const toBen = hub.parcels.filter((p) => p.to === BEN);
    expect(toBen.length).toBeGreaterThan(1);
    for (const p of toBen) expect(p.data.length).toBeLessThan(60 * 1024);
  });

  it("follows the owner's new commits, and fetches only those", async () => {
    const { ana, ben } = await twoMembers();
    const id = await anaShares(ana, ben);
    await ben.share.fetch(id);
    await settle(ana, ben);
    ana.git.addCommit("warm");
    await settle(ana, ben);
    expect(ben.share.view().shared[0]).toMatchObject({ head: ana.git.refs.get("warm"), have: false });
    await ben.share.fetch(id);
    await settle(ana, ben);
    expect(ana.git.packs.at(-1)?.commits).toBe(1);
    expect(ben.share.view().shared[0].have).toBe(true);
  });

  it("leaves out haves the owner doesn't know", async () => {
    const { ana, ben } = await twoMembers();
    const id = await anaShares(ana, ben);
    await ben.git.branches.create("mine");
    ben.git.addCommit("mine");
    await ben.share.fetch(id);
    await settle(ana, ben);
    expect(ana.git.packs[0].have).toEqual([ben.git.refs.get("main")]);
  });

  it("won't hand over a branch nobody shared", async () => {
    const { ana, ben } = await twoMembers();
    await ana.git.branches.create("secret");
    ana.git.addCommit("secret");
    const asked = ben.share.request(ANA, "secret").catch((e: Error) => e.message);
    await settle(ana, ben);
    expect(await asked).toMatch(/isn't shared/);
    expect(ana.git.packs).toEqual([]);
  });

  it("tries a branch with sync paused first, on a branch of its own, and goes back to the room", async () => {
    const { ana, ben } = await twoMembers();
    const id = await anaShares(ana, ben);
    const head = ana.git.refs.get("warm");
    await ben.share.tryBranch(id);
    await settle(ana, ben);
    expect(ben.events.filter((e) => e !== "engine started")[0]).toBe("pause");
    expect(ben.git.calls.filter((c) => !c.startsWith("unpack"))).toEqual(["create try/ana/warm main", "switch try/ana/warm", `checkout ${head}`]);
    expect(ben.share.view()).toMatchObject({ paused: true, branch: "try/ana/warm" });

    await ben.share.backToRoom();
    await settle(ana, ben);
    expect(ben.git.calls.at(-1)).toBe("switch main");
    expect(ben.events.filter((e) => e !== "engine started")).toEqual(["pause", "resume"]);
    expect(ben.share.view().paused).toBe(false);
  });

  it("starts a branch from the look as it is now, so the room's branch and the new one both hold edits not yet committed", async () => {
    const { ana } = await twoMembers();
    ana.git.changed = 2;
    await ana.share.newBranch("warm");
    expect(ana.git.calls).toEqual(["commit Before switching to warm", "create warm HEAD", "switch warm"]);
    expect(ana.git.refs.get("warm")).toBe(ana.git.refs.get("main"));
    expect(ana.git.branch).toBe("warm");
  });

  it("starts a branch without a commit when nothing changed since the last one", async () => {
    const { ana } = await twoMembers();
    const head = ana.git.refs.get("main");
    await ana.share.newBranch("warm");
    expect(ana.git.calls).toEqual(["create warm HEAD", "switch warm"]);
    expect(ana.git.refs.get("warm")).toBe(head);
  });

  it("won't start a branch whose name is taken, case aside, and commits nothing first", async () => {
    const { ana } = await twoMembers();
    await ana.git.branches.create("warm");
    const head = ana.git.refs.get("main");
    ana.git.changed = 2;
    await expect(ana.share.newBranch("Warm")).rejects.toMatchObject({ code: "name-taken" });
    expect(ana.share.view().problem).toBe("There's already a branch with that name.");
    expect(ana.git.calls).toEqual(["create warm HEAD"]);
    expect(ana.git.refs.get("main")).toBe(head);
    expect(ana.git.changed).toBe(2);
  });

  it("won't start a branch whose name the history refuses, and commits nothing first", async () => {
    const { ana } = await twoMembers();
    const head = ana.git.refs.get("main");
    ana.git.changed = 2;
    await expect(ana.share.newBranch("warm look")).rejects.toMatchObject({ code: "bad-name" });
    expect(ana.share.view().problem).toBe("A name can't hold spaces.");
    expect(ana.git.calls).toEqual([]);
    expect(ana.git.refs.get("main")).toBe(head);
    expect(ana.git.changed).toBe(2);
    expect(ana.git.branch).toBe("main");
    expect(ana.share.view().paused).toBe(false);
  });

  it("merges a shared branch into the branch the room follows", async () => {
    const { ana, ben } = await twoMembers();
    await ben.git.branches.create("cool");
    ben.git.addCommit("cool");
    const { id } = await ben.share.share("cool");
    await settle(ana, ben);
    const result = await ana.share.merge(id);
    expect(ana.git.calls.at(-1)).toBe(`merge ${ben.git.refs.get("cool")}`);
    expect(result.notInCatalogue).toEqual(["x"]);
    expect(ana.events).toEqual(["engine started"]);
  });

  it("stops offering a merge of a branch already merged, until its owner moves it on", async () => {
    const { ana, ben } = await twoMembers();
    await ben.git.branches.create("cool");
    ben.git.addCommit("cool");
    const { id } = await ben.share.share("cool");
    await settle(ana, ben);
    expect(ana.share.view().shared[0]).toMatchObject({ name: "cool", merged: false });
    await ana.share.merge(id);
    await settle(ana, ben);
    expect(ana.share.view().shared[0]).toMatchObject({ name: "cool", merged: true });
    ben.git.addCommit("cool");
    await settle(ana, ben);
    expect(ana.share.view().shared[0]).toMatchObject({ head: ben.git.refs.get("cool"), merged: false });
  });

  it("pauses when the history is switched away from the room's branch elsewhere, and resumes on the way back", async () => {
    const { ana } = await twoMembers();
    await ana.git.branches.create("side");
    await ana.git.branches.switch("side");
    await settle(ana);
    expect(ana.events).toEqual(["engine started", "pause"]);
    await ana.git.branches.switch("main");
    await settle(ana);
    expect(ana.events).toEqual(["engine started", "pause", "resume"]);
  });

  it("gives up on an owner who goes quiet, and says so", async () => {
    const { ana, ben } = await twoMembers();
    const id = await anaShares(ana, ben);
    await ana.engine.stop();
    ben.share.stop();
    const share = new BranchShare({
      git: ben.git,
      engine: ben.engine,
      trunk: { get: () => "main", set: () => {} },
      pause: () => {},
      resume: async () => {},
      onChange: () => {},
      askTimeoutMs: 50,
    });
    await share.start();
    await expect(share.fetch(id)).rejects.toThrow(/Ana stopped answering/);
    expect(share.view().shared[0]).toMatchObject({ state: "failed" });
    share.stop();
  });

  it("pauses before a switch made elsewhere writes anything, and resumes once the switch back is done", async () => {
    const { ana } = await twoMembers();
    await ana.git.branches.create("side");
    const atWrite: string[][] = [];
    ana.git.onWrite = () => void atWrite.push([...ana.events]);
    await ana.git.branches.switch("side");
    expect(atWrite[0]).toContain("pause");
    await ana.git.branches.switch("main");
    expect(atWrite[1]).not.toContain("resume");
    await settle(ana);
    expect(ana.events.at(-1)).toBe("resume");
  });

  it("leaves sync running for a merge into the room's branch, whose result is meant for the room", async () => {
    const { ana } = await twoMembers();
    await ana.git.merge(ana.git.refs.get("main")!);
    await settle(ana);
    expect(ana.events).toEqual(["engine started"]);
  });

  it("pauses before the engine starts when the history is on another branch at launch", async () => {
    const room = await deriveRoom(makeRoomCode());
    const git = new FakeGit();
    await git.branches.create("side");
    git.branch = "side";
    const ana = await member(room, new Hub(), ANA, git, { trunk: "main" });
    expect(ana.events.slice(0, 2)).toEqual(["pause", "engine started"]);
    await settle(ana);
    expect(ana.share.view().pausedBy).toBe("launch");
  });

  it("tells a switch made in this window from one made elsewhere, by another program", async () => {
    const { ana } = await twoMembers();
    await ana.git.branches.create("side");
    await ana.git.branches.switch("side");
    await settle(ana);
    expect(ana.share.view()).toMatchObject({ paused: true, pausedBy: "here" });
    await ana.git.branches.switch("main");
    await settle(ana);
    expect(ana.share.view()).toMatchObject({ paused: false, pausedBy: null });

    ana.git.branch = "side";
    ana.git.notify();
    await settle(ana);
    expect(ana.share.view()).toMatchObject({ paused: true, pausedBy: "elsewhere" });
    await ana.git.branches.create("other");
    await ana.git.branches.switch("other");
    await settle(ana);
    expect(ana.share.view().pausedBy).toBe("here");
  });

  it("notices the history moved to another branch by another program, which tells it nothing, and pauses", async () => {
    const room = await deriveRoom(makeRoomCode());
    const git = new FakeGit();
    await git.branches.create("side");
    const ana = await member(room, new Hub(), ANA, git, { headPollMs: 20 });
    await settle(ana);
    git.branch = "side";
    await new Promise((r) => setTimeout(r, 120));
    await settle(ana);
    expect(ana.share.view()).toMatchObject({ paused: true, pausedBy: "elsewhere", branch: "side" });
    expect(pausedLine(ana.share.view()).text).toMatch(/^Another program moved this shoot to side/);
    git.branch = "main";
    await new Promise((r) => setTimeout(r, 120));
    await settle(ana);
    expect(ana.share.view()).toMatchObject({ paused: false });
    expect(ana.events.at(-1)).toBe("resume");
  });

  it("puts a pause in words that don't claim the person chose a branch someone else switched to", () => {
    const here = pausedLine({ branch: "warm", trunk: "main", pausedBy: "here" });
    expect(here.text).toBe("On warm: your changes stay on it, and the room's wait until you go back.");
    const elsewhere = pausedLine({ branch: "warm", trunk: "main", pausedBy: "elsewhere" });
    expect(elsewhere.text).toBe("Another program moved this shoot to warm: changes here and the room's wait until you go back.");
    expect(elsewhere.text).not.toMatch(/your changes/);
    expect(elsewhere.title).toMatch(/^This window didn't switch it/);
    // Each computer keeps its own history: no other computer can move it.
    expect(`${elsewhere.text} ${elsewhere.title}`).not.toMatch(/computer/i);
    const launch = pausedLine({ branch: null, trunk: "main", pausedBy: "launch" });
    expect(launch.text).toBe("On an older snapshot, not the room's branch: changes here and the room's wait until you go back.");
    for (const line of [here, elsewhere, launch]) expect(line.title).toMatch(/Back to the room/);
  });

  it("keeps sync paused while the history is busy on the way back, and resumes once it isn't", async () => {
    const { ana } = await twoMembers();
    await ana.git.branches.create("side");
    await ana.git.branches.switch("side");
    await settle(ana);
    ana.git.busy = true;
    ana.git.branch = "main";
    ana.git.notify();
    await settle(ana);
    expect(ana.events.at(-1)).toBe("pause");
    ana.git.busy = false;
    await new Promise((r) => setTimeout(r, 700));
    await settle(ana);
    expect(ana.events.at(-1)).toBe("resume");
  });

  it("offers to follow the current branch when the room's was renamed or removed", async () => {
    const { ana } = await twoMembers();
    ana.git.refs.set("trunk", ana.git.refs.get("main")!);
    ana.git.refs.delete("main");
    ana.git.branch = "trunk";
    ana.git.notify();
    await settle(ana);
    expect(ana.share.view()).toMatchObject({ trunkMissing: true, paused: true });
    await ana.share.followCurrent();
    expect(ana.share.view()).toMatchObject({ trunkMissing: false, paused: false, trunk: "trunk" });
  });

  it("ignores a branch entry written in another member's name, and puts back a head someone else moved", async () => {
    const { ana, ben } = await twoMembers();
    const id = await anaShares(ana, ben);
    await ana.git.branches.create("secret");
    ana.git.addCommit("secret");
    ben.engine.record([
      ["c:branch.0badf00d", "name", "secret"],
      ["c:branch.0badf00d", "owner", ANA],
      ["c:branch.0badf00d", "head", ana.git.refs.get("secret")!],
      [`c:branch.${id}`, "head", ana.git.refs.get("main")!],
    ]);
    await settle(ana, ben);
    expect(ben.share.view().shared.map((b) => b.name)).toEqual([]);
    ana.git.notify();
    await settle(ana, ben);
    expect(ana.share.view().shared.map((b) => b.name)).toEqual(["warm"]);
    expect(ben.share.view().shared.map((b) => [b.name, b.head])).toEqual([["warm", ana.git.refs.get("warm")]]);
    const asked = ben.share.request(ANA, "secret").catch((e: Error) => e.message);
    await settle(ana, ben);
    expect(await asked).toMatch(/isn't shared/);
  });

  it("sends one pack per teammate and branch at a time, and stops when told", async () => {
    const { hub, ana, ben } = await twoMembers();
    await anaShares(ana, ben);
    const want = { t: "want", x: "0000000000000001", ref: "warm", have: [] };
    ana.share.onParcel(want, BEN);
    ana.share.onParcel({ ...want, x: "0000000000000002" }, BEN);
    ana.share.onParcel({ ...want, x: "0000000000000003" }, CY);
    ana.share.onParcel({ t: "stop", x: "0000000000000003" }, CY);
    await settle(ana, ben);
    expect(ana.git.packs).toHaveLength(2);
    const sent = (to: string) => hub.parcels.filter((p) => p.to === to && p.from === ANA).length;
    expect(sent(BEN)).toBeGreaterThan(1);
    expect(sent(CY)).toBe(0);
  });

  it("turns away a third pack at once", async () => {
    const { hub, ana, ben } = await twoMembers();
    await anaShares(ana, ben);
    for (const [i, who] of [BEN, CY, "dddddddddddddddd"].entries())
      ana.share.onParcel({ t: "want", x: `000000000000000${i}`, ref: "warm", have: [] }, who);
    await settle(ana, ben);
    expect(ana.git.packs).toHaveLength(2);
    expect(hub.parcels.filter((p) => p.to === "dddddddddddddddd")).toHaveLength(1);
  });

  it("tells a teammate only a plain reason when it can't send", async () => {
    const { ana, ben } = await twoMembers();
    const id = await anaShares(ana, ben);
    ana.git.packError = Object.assign(new Error("ENOENT C:\\Users\\ana\\shoot\\.safelight\\git"), { code: "damaged" });
    await expect(ben.share.fetch(id)).rejects.toThrow(/^They couldn't send that branch\.$/);
  });

  it("asks once while a fetch is under way", async () => {
    const { hub, ana, ben } = await twoMembers();
    const id = await anaShares(ana, ben);
    const [a, b] = [ben.share.fetch(id), ben.share.fetch(id)];
    await settle(ana, ben);
    expect(await a).toBe(await b);
    expect(hub.parcels.filter((p) => p.from === BEN && p.to === ANA)).toHaveLength(2);
  });

  it("waits as long as parts keep coming, however long the whole pack takes", async () => {
    const room = await deriveRoom(makeRoomCode());
    const hub = new Hub();
    const ownerGit = new FakeGit();
    await ownerGit.branches.create("warm");
    for (let i = 0; i < 10; i++) ownerGit.addCommit("warm");
    const ben = await member(room, hub, BEN, new FakeGit(), { askTimeoutMs: 120 });
    const asked = ben.share.request(ANA, "warm");
    await new Promise((r) => setTimeout(r, 20));
    const opened = readPayload(await openEntry(room, hub.parcels[0].data));
    const want = opened?.kind === "parcel" && typeof opened.body === "object" && opened.body !== null && "x" in opened.body ? String(opened.body.x) : "";
    const pack = await ownerGit.objects.pack({ ref: "warm" });
    const parts = [...packParcels(want, pack)];
    expect(parts.length).toBeGreaterThan(2);
    for (const part of parts) {
      await new Promise((r) => setTimeout(r, 60));
      ben.share.onParcel(part, ANA);
    }
    expect(await asked).toBe(ownerGit.refs.get("warm"));
  });

  it("names the branch a try makes with letters git takes, from the room's branch", async () => {
    const { ana, ben } = await twoMembers();
    await ana.git.branches.create("Feature/Warm_Look");
    ana.git.addCommit("Feature/Warm_Look");
    const { id } = await ana.share.share("Feature/Warm_Look");
    await settle(ana, ben);
    await ben.git.branches.create("elsewhere");
    await ben.git.branches.switch("elsewhere");
    await ben.share.tryBranch(id);
    expect(ben.git.calls).toContain("create try/ana/feature/warm-look main");
  });

  it("saves the branch it is on before sharing it, so teammates get its look, and says so", async () => {
    const { ana, ben } = await twoMembers();
    await ana.git.branches.create("warm");
    await ana.git.branches.switch("warm");
    await settle(ana);
    ana.git.changed = 3;
    const shared = await ana.share.share("warm");
    expect(shared.saved).toBe(3);
    expect(ana.git.calls).toContain("commit Share warm");
    await settle(ana, ben);
    expect(ben.share.view().shared[0].head).toBe(ana.git.refs.get("warm"));
    expect((await ana.share.share("warm")).saved).toBe(0);
  });

  it("offers to update a shared branch with unsaved changes, saving it", async () => {
    const { ana, ben } = await twoMembers();
    await ana.git.branches.create("warm");
    await ana.git.branches.switch("warm");
    const { id } = await ana.share.share("warm");
    ana.git.changed = 2;
    ana.git.notify();
    await settle(ana, ben);
    expect(ana.share.view().shared[0]).toMatchObject({ mine: true, unsaved: 2 });
    expect(await ana.share.update(id)).toBe(2);
    await settle(ana, ben);
    expect(ana.share.view().shared[0].unsaved).toBe(0);
    expect(ben.share.view().shared[0].head).toBe(ana.git.refs.get("warm"));
  });

  it("stops sharing, for everyone", async () => {
    const { ana, ben } = await twoMembers();
    const id = await anaShares(ana, ben);
    ana.share.unshare(id);
    await settle(ana, ben);
    expect(ben.share.view().shared).toEqual([]);
  });
});
