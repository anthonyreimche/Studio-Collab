// The 1.1 workflow end to end through a real shared folder: sending photos to
// a teammate and their "Assigned to me" filter, review notes, the activity
// feed, the person's name for the project history, and a branch shared,
// fetched, tried with sync paused and left again.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CollabSession } from "../src/app/session";
import { FakeGit } from "./support/fake-git";
import { portsRig, type PortsRig } from "./support/ports";

let shared: string;
const sessions: CollabSession[] = [];
beforeEach(() => {
  shared = mkdtempSync(join(tmpdir(), "studio-collab-workflow-"));
});
afterEach(async () => {
  await Promise.all(sessions.splice(0).map((s) => s.dispose()));
  rmSync(shared, { recursive: true, force: true });
});

interface Rig extends PortsRig {
  session: CollabSession;
}

function rig(name: string, extra: { git?: FakeGit; person?: string; settings?: Record<string, unknown> } = {}): Rig {
  const made = portsRig(name, shared, undefined, extra.git ?? null);
  made.person.name = extra.person ?? "";
  for (const [k, v] of Object.entries(extra.settings ?? {})) made.settings.set(k, v);
  const session = new CollabSession(made.ports);
  sessions.push(session);
  session.start();
  return { ...made, session };
}

async function until(check: () => boolean, ms = 8000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 20));
  }
}

const FOLDER = { transport: "folder", folderToken: "shared", folderLabel: "Shared" } as const;

async function pair(git?: { ana: FakeGit; ben: FakeGit }) {
  const ana = rig("Ana", { git: git?.ana });
  const code = await ana.session.createRoom(FOLDER);
  const ben = rig("Ben", { git: git?.ben });
  await ben.session.joinRoom(code, FOLDER);
  await until(() => ana.session.getView().team.some((t) => t.name === "Ben"));
  await until(() => ben.session.getView().team.some((t) => t.name === "Ana"));
  return { ana, ben };
}

describe("sending photos to a teammate", () => {
  it("sets the assignee and the stage, and their Assigned to me filter shows only those", async () => {
    const { ana, ben } = await pair();
    const benId = ben.session.getView().memberId;
    expect(ana.session.getView().team[0]).toEqual({ id: ana.session.getView().memberId, name: "You" });
    ana.session.assign(["1"], benId, "editing");
    await until(() => ben.session.photoInfo("1")?.assignee === benId);
    expect(ben.session.photoInfo("1")).toMatchObject({ assigneeName: "you", stage: "culled" });
    expect(ana.session.photoInfo("1")).toMatchObject({ assigneeName: "Ben" });
    expect(ben.session.stageBadge("1")).toBe("culled");
    expect(ben.session.assigneeBadge("1")).toBe("you");

    ben.session.setFilter({ ...ben.session.getView().filter, assignedToMe: true });
    expect(ben.filter.test?.("1")).toBe(true);
    expect(ben.filter.test?.("2")).toBe(false);

    ana.session.assign(["1"], "", null);
    await until(() => ben.session.photoInfo("1")?.assignee === "");
    expect(ben.session.photoInfo("1")?.stage).toBe("culled");
  });

  it("never moves a photo back: one already at or past the task's stage keeps its stage", async () => {
    const { ana, ben } = await pair();
    const benId = ben.session.getView().memberId;
    ana.session.setStage(["1"], "culled");
    ana.session.setStage(["2"], "edited");
    await until(() => ben.session.photoInfo("2")?.stage === "edited");
    ana.session.assign(["1", "2"], benId, "culling");
    await until(() => ben.session.photoInfo("2")?.assignee === benId);
    expect(ben.session.photoInfo("1")?.stage).toBe("culled");
    expect(ben.session.photoInfo("2")?.stage).toBe("edited");
    expect(ana.session.activity(1)[0]).toMatchObject({ what: "sent them to Ben" });
    ana.session.assign(["2"], benId, "editing");
    ana.session.assign(["1"], benId, "export");
    await until(() => ben.session.photoInfo("1")?.stage === "edited");
    expect(ben.session.photoInfo("2")?.stage).toBe("edited");
  });

  it("doesn't say photos moved to a stage they were already at", async () => {
    const { ana, ben } = await pair();
    const benId = ben.session.getView().memberId;
    ana.session.assign(["1", "2"], benId, "editing");
    await until(() => ben.session.photoInfo("2")?.stage === "culled");
    ana.session.assign(["1", "2"], "", null);
    await until(() => ben.session.photoInfo("2")?.assignee === "");
    ana.session.assign(["1", "2"], benId, "editing");
    await until(() => ben.session.photoInfo("2")?.assignee === benId);
    expect(ana.session.activity(1)[0]).toMatchObject({ who: "You", what: "sent them to Ben", where: "2 photos" });
  });
});

describe("review notes", () => {
  it("pins a note to a point; a teammate replies and resolves it", async () => {
    const { ana, ben } = await pair();
    ana.session.startNote("1");
    expect(ana.session.getView().noteDraft).toEqual({ photoId: "1", x: -1, y: -1 });
    ana.session.postNote("not placed yet");
    expect(ana.session.notesFor("1")).toEqual([]);
    ana.session.placeNote(0.3, 0.4);
    ana.session.postNote("Straighten the horizon");
    expect(ana.session.getView().noteDraft).toBeNull();
    await until(() => ben.session.notesFor("1").length === 1);
    const [note] = ben.session.notesFor("1");
    expect(note).toMatchObject({ x: 0.3, y: 0.4, text: "Straighten the horizon", by: ana.session.getView().memberId });
    ben.session.replyToNote("1", note.id, "Done");
    ben.session.resolveNote("1", note.id, true);
    await until(() => ana.session.notesFor("1")[0]?.done === true);
    expect(ana.session.notesFor("1")[0].replies.map((r) => r.text)).toEqual(["Done"]);
    expect(ana.catalog.writes).toEqual([]);
  });
});

describe("activity", () => {
  it("lists who changed what, newest first, and opens the photo", async () => {
    const { ana, ben } = await pair();
    ana.catalog.change("1", { rating: 4 });
    await until(() => ben.session.activity(10).some((a) => a.who === "Ana"));
    expect(ben.session.activity(10)[0]).toMatchObject({ who: "Ana", what: "rated it ★4, moved it to Culled", where: "IMG_0001.CR3", photos: ["p:Day 1/IMG_0001.CR3"] });
    ben.catalog.change("2", { flag: "pick" });
    await until(() => ben.session.activity(10)[0]?.who === "You");
    ben.session.openPhoto("p:Day 1/IMG_0001.CR3");
    expect(ben.opened).toEqual(["1"]);
  });
});

describe("quitting", () => {
  it("shows teammates the member is gone as the window closes", async () => {
    const { ana, ben } = await pair();
    await until(() => ana.session.getView().engine?.members.find((m) => m.name === "Ben")?.fresh === true);
    await new Promise((r) => setTimeout(r, 50));
    ben.closeWindow();
    await until(() => ana.session.getView().engine?.members.find((m) => m.name === "Ben")?.fresh === false);
  });
});

describe("a burst of changes", () => {
  it("reads as one line, each verb once", async () => {
    const { ana, ben } = await pair();
    ana.catalog.change("1", { rating: 2 });
    await until(() => ben.catalog.get("1").rating === 2);
    ana.catalog.change("2", { rating: 4 });
    await until(() => ben.catalog.get("2").rating === 4);
    expect(ben.session.activity(10)[0]).toMatchObject({ who: "Ana", what: "rated them, moved them to Culled", where: "2 photos" });
  });
});

describe("the name the project history records", () => {
  it("is the Studio Collab name, when the person allows it", async () => {
    const ana = rig("Ana");
    expect(ana.person.name).toBe("Ana");
    ana.session.setProfile({ name: "Ana Lee", role: "culler" });
    expect(ana.person.name).toBe("Ana Lee");
  });

  it("leaves a name set in Preferences at start, and leaves it alone when the preference is off", async () => {
    const kept = rig("Ana", { person: "Anthony" });
    expect(kept.person.name).toBe("Anthony");
    const off = rig("Ben", { settings: { historyName: false } });
    off.session.setProfile({ name: "Ben Ng", role: "editor" });
    expect(off.person.name).toBe("");
  });
});

describe("shared branches through the room", () => {
  it("shares a branch; a teammate fetches it, tries it with sync paused, and goes back", async () => {
    const anaGit = new FakeGit();
    const benGit = new FakeGit(anaGit);
    const { ana, ben } = await pair({ ana: anaGit, ben: benGit });
    await anaGit.branches.create("warm");
    anaGit.addCommit("warm");
    anaGit.addCommit("warm");
    await ana.session.shareBranch("warm");
    await until(() => (ben.session.getView().branches?.shared.length ?? 0) === 1);
    const [warm] = ben.session.getView().branches!.shared;
    expect(warm).toMatchObject({ name: "warm", ownerName: "Ana", have: false });

    await ben.session.tryBranch(warm.id);
    expect(ben.session.getView().branchNote).toBe("");
    expect(ben.session.getView().branches).toMatchObject({ paused: true, branch: "try/ana/warm", trunk: "main" });
    expect(benGit.calls.at(-1)).toBe(`checkout ${anaGit.refs.get("warm")}`);

    ben.catalog.change("2", { rating: 1 });
    ana.catalog.change("1", { rating: 5 });
    await until(() => ben.session.activity(20).some((a) => a.what.includes("★5")));
    await new Promise((r) => setTimeout(r, 300));
    expect(ana.catalog.get("2").rating).toBe(0);
    expect(ben.catalog.get("1").rating).toBe(0);

    await ben.session.backToRoom();
    expect(ben.session.getView().branches?.paused).toBe(false);
    await until(() => ben.catalog.get("1").rating === 5);
  });
});

describe("a side branch never leaks into the room", () => {
  it("when it is switched to outside the panel: sync pauses before the switch writes", async () => {
    const anaGit = new FakeGit();
    const benGit = new FakeGit(anaGit);
    const { ana, ben } = await pair({ ana: anaGit, ben: benGit });
    await benGit.branches.create("side");
    benGit.onWrite = (e) => {
      if (e.kind === "switch" && e.ref === "side") ben.catalog.change("1", { rating: 1, keywords: ["side look"] });
      if (e.kind === "switch" && e.ref === "main") ben.catalog.change("1", { rating: 0, keywords: [] });
    };
    await benGit.branches.switch("side");
    await new Promise((r) => setTimeout(r, 600));
    expect(ana.catalog.get("1")).toMatchObject({ rating: 0, keywords: [] });
    ana.catalog.change("2", { rating: 5 });
    await until(() => ben.session.activity(20).some((a) => a.what.includes("★5")));
    expect(ben.catalog.get("2").rating).toBe(0);
    await benGit.branches.switch("main");
    await until(() => ben.catalog.get("2").rating === 5);
    expect(ana.catalog.get("1")).toMatchObject({ rating: 0, keywords: [] });
  });

  it("when a member joins on it: it doesn't become the room's branch, and nothing of it is sent", async () => {
    const anaGit = new FakeGit();
    const benGit = new FakeGit(anaGit);
    await benGit.branches.create("side");
    benGit.branch = "side";
    const ana = rig("Ana", { git: anaGit });
    const code = await ana.session.createRoom(FOLDER);
    const ben = rig("Ben", { git: benGit });
    ben.catalog.change("1", { rating: 3 });
    await ben.session.joinRoom(code, FOLDER);
    await until(() => ana.session.getView().team.some((t) => t.name === "Ben"));
    await new Promise((r) => setTimeout(r, 600));
    expect(ana.catalog.get("1").rating).toBe(0);
    expect(ben.session.getView().branches).toMatchObject({ trunk: "main", branch: "side", paused: true, pausedBy: "launch" });
    benGit.onWrite = (e) => {
      if (e.kind === "switch" && e.ref === "main") ben.catalog.change("1", { rating: 0 });
    };
    await ben.session.backToRoom();
    expect(benGit.calls.at(-1)).toBe("switch main");
    await until(() => ben.session.getView().branches?.paused === false);
    ana.catalog.change("2", { rating: 4 });
    await until(() => ben.catalog.get("2").rating === 4);
    expect(ana.catalog.get("1").rating).toBe(0);
  });

  it("when the room is made on it: the maker's main reaches the room once back, and the branch's look never does", async () => {
    const anaGit = new FakeGit();
    const benGit = new FakeGit(anaGit);
    await anaGit.branches.create("side");
    anaGit.branch = "side";
    const ana = rig("Ana", { git: anaGit });
    ana.catalog.change("1", { rating: 3 });
    const code = await ana.session.createRoom(FOLDER);
    expect(ana.session.getView().branches).toMatchObject({ trunk: "main", paused: true });
    const ben = rig("Ben", { git: benGit });
    await ben.session.joinRoom(code, FOLDER);
    await until(() => ben.session.getView().team.some((t) => t.name === "Ana"));
    anaGit.onWrite = (e) => {
      if (e.kind === "switch" && e.ref === "main") ana.catalog.change("1", { rating: 5 });
    };
    await ana.session.backToRoom();
    await until(() => ben.catalog.get("1").rating === 5);
    expect(ben.session.activity(10).some((a) => a.what.includes("★3"))).toBe(false);
  });

  it("when the maker's history has no main: the room follows the maker's branch, and says nothing of it in Activity", async () => {
    const anaGit = new FakeGit();
    anaGit.refs.set("studio", anaGit.refs.get("main")!);
    anaGit.refs.delete("main");
    anaGit.branch = "studio";
    const benGit = new FakeGit(anaGit);
    benGit.refs.set("studio", benGit.refs.get("main")!);
    const { ana, ben } = await pair({ ana: anaGit, ben: benGit });
    expect(ana.session.getView().branches).toMatchObject({ trunk: "studio", paused: false });
    await until(() => ben.session.getView().branches?.trunk === "studio");
    expect(ben.session.getView().branches).toMatchObject({ branch: "main", paused: true, pausedBy: "launch" });
    expect(ana.session.activity(10)).toEqual([]);
    expect(ben.session.activity(10)).toEqual([]);
  });

  it("when the app starts on it: the branch's look isn't taken for offline changes", async () => {
    const anaGit = new FakeGit();
    const benGit = new FakeGit(anaGit);
    const { ana, ben } = await pair({ ana: anaGit, ben: benGit });
    await benGit.branches.create("side");
    await benGit.branches.switch("side");
    await ben.session.dispose();
    sessions.splice(sessions.indexOf(ben.session), 1);
    ben.catalog.change("1", { rating: 2, flag: "reject" });
    const again = new CollabSession(ben.ports);
    sessions.push(again);
    again.start();
    await until(() => again.getView().phase === "running");
    await new Promise((r) => setTimeout(r, 600));
    expect(ana.catalog.get("1")).toMatchObject({ rating: 0, flag: "none" });
    expect(again.getView().branches?.paused).toBe(true);
  });
});
