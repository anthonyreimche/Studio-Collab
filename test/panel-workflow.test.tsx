// @vitest-environment jsdom
// The 1.1 panel parts, driven like a person would: send a photo to a teammate
// and filter to "Assigned to me", pin a review note on the photo in Develop
// and see its pin, read the activity feed and open a photo from it, share and
// try a branch, and the thumbnail badges.

import { webcrypto } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CollabSession } from "../src/app/session";
import { initRuntime } from "../src/rt";
import type { CatalogPhoto } from "../src/safelight";
import { AssigneeBadge, StageBadge } from "../src/ui/Badges";
import { CollabPanel } from "../src/ui/CollabPanel";
import { NotesOverlay } from "../src/ui/Notes";
import { FakeGit } from "./support/fake-git";
import { canvas, confirmed, fakeHost, fakeUi } from "./support/fake-ui";
import { portsRig } from "./support/ports";

beforeAll(() => {
  if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
});

let shared: string;
const sessions: CollabSession[] = [];
beforeEach(() => {
  shared = mkdtempSync(join(tmpdir(), "studio-collab-panel-workflow-"));
  confirmed.titles = [];
  confirmed.answer = true;
  canvas.tool = null;
});
afterEach(async () => {
  cleanup();
  await Promise.all(sessions.splice(0).map((s) => s.dispose()));
  rmSync(shared, { recursive: true, force: true });
});

const FOLDER = { transport: "folder", folderToken: "shared", folderLabel: "Shared" } as const;

function start(name: string, git: FakeGit | null = null) {
  const rig = portsRig(name, shared, undefined, git);
  const session = new CollabSession(rig.ports);
  sessions.push(session);
  session.start();
  return { ...rig, session };
}

async function pair(git?: { ana: FakeGit; ben: FakeGit }) {
  const ana = start("Ana", git?.ana ?? null);
  const code = await ana.session.createRoom(FOLDER);
  const ben = start("Ben", git?.ben ?? null);
  await ben.session.joinRoom(code, FOLDER);
  await waitFor(() => expect(ana.session.getView().team.map((t) => t.name)).toContain("Ben"), { timeout: 5000 });
  await waitFor(() => expect(ben.session.getView().team.map((t) => t.name)).toContain("Ana"), { timeout: 5000 });
  return { ana, ben };
}

const asPhoto = (id: string) => ({ id }) as CatalogPhoto;

describe("sending to a teammate", () => {
  it("sends the selection to Ben for editing, and Ben filters to what is assigned to him", async () => {
    const { ana, ben } = await pair();
    ana.where.now = { module: "library", developPhotoId: null, photoId: "1", selectedIds: ["1"] };
    ana.where.fire();
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    fireEvent.change(screen.getByLabelText("Send to"), { target: { value: ben.session.getView().memberId } });
    fireEvent.change(screen.getByLabelText("For"), { target: { value: "editing" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText("Assigned to Ben");
    expect(screen.getByRole("button", { name: "Culled" }).getAttribute("aria-pressed")).toBe("true");
    await waitFor(() => expect(ben.session.photoInfo("1")?.assigneeName).toBe("you"), { timeout: 5000 });

    cleanup();
    initRuntime(React, fakeUi, ben.session, fakeHost);
    render(<CollabPanel />);
    fireEvent.click(screen.getByLabelText("Assigned to me"));
    expect(ben.filter.test?.("1")).toBe(true);
    expect(ben.filter.test?.("2")).toBe(false);
  }, 15_000);
});

describe("review notes", () => {
  it("pins a note where the photo is clicked in Develop, shows its pin, and threads a reply", async () => {
    const { ana, ben } = await pair();
    ana.where.now = { module: "develop", developPhotoId: "1", photoId: "1", selectedIds: ["1"] };
    ana.where.fire();
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(
      <>
        <CollabPanel />
        <svg>
          <NotesOverlay />
        </svg>
      </>,
    );
    expect(screen.getByText("No notes on this photo.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    expect(canvas.tool).not.toBeNull();
    const Tool = canvas.tool!.overlay;
    const placing = render(<Tool rect={{ x: 0, y: 0, w: 100, h: 100 }} />);
    fireEvent.pointerDown(placing.container.querySelector("[data-note-surface]")!, { button: 0, clientX: 30, clientY: 40 });
    expect(canvas.tool).toBeNull();
    placing.unmount();
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Straighten the horizon" } });
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    const list = await screen.findByRole("list", { name: "Notes" });
    expect(within(list).getByRole("button", { name: "1. Straighten the horizon" })).toBeTruthy();
    const dot = document.querySelector("[data-note-pin] circle");
    expect(dot?.getAttribute("cx")).toBe("30");
    expect(dot?.getAttribute("cy")).toBe("40");
    expect(dot?.hasAttribute("data-selected")).toBe(true);

    fireEvent.change(screen.getByLabelText("Reply to note 1"), { target: { value: "Will do" } });
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    await waitFor(() => expect(ben.session.notesFor("1")[0]?.replies).toHaveLength(1), { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: "Resolve note 1" }));
    await waitFor(() => expect(ben.session.notesFor("1")[0]?.done).toBe(true), { timeout: 5000 });
  }, 15_000);

  it("says notes are for one photo at a time when several are selected", async () => {
    const { ana } = await pair();
    ana.where.now = { module: "library", developPhotoId: null, photoId: "1", selectedIds: ["1", "2"] };
    ana.where.fire();
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    expect(screen.getByText("Select one photo to see its notes.")).toBeTruthy();
    expect(screen.queryByText("No notes on this photo.")).toBeNull();
    expect(screen.getByRole("button", { name: "Add note" }).hasAttribute("disabled")).toBe(true);
  }, 15_000);

  it("keeps the pins off the photo when the preference says so", async () => {
    const { ana } = await pair();
    ana.where.now = { module: "develop", developPhotoId: "1", photoId: "1", selectedIds: ["1"] };
    ana.where.fire();
    ana.session.startNote("1");
    ana.session.placeNote(0.5, 0.5);
    ana.session.postNote("Dust");
    initRuntime(React, fakeUi, ana.session, fakeHost);
    const { container } = render(<NotesOverlay />);
    await waitFor(() => expect(container.querySelectorAll("[data-note-pin]")).toHaveLength(1));
    act(() => ana.ports.settings.set("notesOnPhoto", false));
    await waitFor(() => expect(container.querySelectorAll("[data-note-pin]")).toHaveLength(0));
  }, 15_000);

  it("shows a teammate's reply and who resolved it in the list, the whole thread on hover", async () => {
    const { ana, ben } = await pair();
    ana.where.now = { module: "develop", developPhotoId: "1", photoId: "1", selectedIds: ["1"] };
    ana.where.fire();
    ana.session.startNote("1");
    ana.session.placeNote(0.5, 0.5);
    ana.session.postNote("Check the horizon");
    await waitFor(() => expect(ben.session.notesFor("1")).toHaveLength(1), { timeout: 5000 });
    const id = ben.session.notesFor("1")[0].id;
    ben.session.replyToNote("1", id, "On it");
    ben.session.resolveNote("1", id, true);
    await waitFor(() => expect(ana.session.notesFor("1")[0]?.done).toBe(true), { timeout: 5000 });
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    const list = await screen.findByRole("list", { name: "Notes" });
    expect(within(list).getByText(/^You, .+ · Ben: On it · Ben resolved it$/)).toBeTruthy();
    const row = within(list).getByRole("button", { name: "1. Check the horizon" });
    expect(row.getAttribute("title")).toBe(["Check the horizon", "Ben: On it", "Ben resolved it"].join("\n"));
  }, 15_000);
});

describe("activity", () => {
  it("lists a teammate's change and opens its photo", async () => {
    const { ana, ben } = await pair();
    initRuntime(React, fakeUi, ben.session, fakeHost);
    render(<CollabPanel />);
    ana.catalog.change("2", { flag: "pick" });
    const row = await screen.findByRole("button", { name: "IMG_0002.CR3: Ana picked it, moved it to Culled" }, { timeout: 5000 });
    expect(row.getAttribute("title")).toBe("IMG_0002.CR3: Ana picked it, moved it to Culled. Click to open the photo.");
    fireEvent.click(row);
    expect(ben.opened).toEqual(["2"]);
  }, 15_000);

  it("selects the photos a change to several touched, and leaves a line about none as text with its whole line on hover", async () => {
    const { ana, ben } = await pair();
    initRuntime(React, fakeUi, ben.session, fakeHost);
    render(<CollabPanel />);
    ana.session.assign(["1", "2"], ben.session.getView().memberId, null);
    const row = await screen.findByRole("button", { name: "2 photos: Ana sent them to you" }, { timeout: 5000 });
    fireEvent.click(row);
    expect(ben.opened).toEqual(["1+2"]);
    ana.session.createCollection("Selects");
    const line = await screen.findByTitle("Ana named a team collection “Selects”", {}, { timeout: 5000 });
    expect(line.tagName).toBe("LI");
    expect(within(line).queryByRole("button")).toBeNull();
  }, 15_000);
});

describe("branches", () => {
  it("shares a branch; a teammate tries it and goes back to the room", async () => {
    const anaGit = new FakeGit();
    const benGit = new FakeGit(anaGit);
    const { ana, ben } = await pair({ ana: anaGit, ben: benGit });
    await anaGit.branches.create("warm");
    anaGit.addCommit("warm");
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    await screen.findByText("On main, the branch the room follows.");
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    await screen.findByRole("button", { name: "Stop sharing warm" });
    cleanup();

    initRuntime(React, fakeUi, ben.session, fakeHost);
    render(<CollabPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Try warm" }, { timeout: 5000 }));
    await screen.findByText(/On try\/ana\/warm: your changes stay on it/, {}, { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: "Back to the room" }));
    await screen.findByText("On main, the branch the room follows.");
  }, 20_000);

  it("keeps a refused branch name in the box so it can be fixed, and clears it once the branch starts", async () => {
    const git = new FakeGit();
    await git.branches.create("warm");
    const ana = start("Ana", git);
    await ana.session.createRoom(FOLDER);
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    const box = await screen.findByRole("textbox", { name: "New branch name" });
    fireEvent.change(box, { target: { value: "Warm" } });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await screen.findByText("There's already a branch with that name.");
    expect((box as HTMLInputElement).value).toBe("Warm");
    fireEvent.change(box, { target: { value: "cool" } });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect((box as HTMLInputElement).value).toBe(""));
  }, 20_000);

  it("stops offering Merge once the branch is merged", async () => {
    const anaGit = new FakeGit();
    const benGit = new FakeGit(anaGit);
    const { ana, ben } = await pair({ ana: anaGit, ben: benGit });
    await anaGit.branches.create("warm");
    anaGit.addCommit("warm");
    await ana.session.shareBranch("warm");
    initRuntime(React, fakeUi, ben.session, fakeHost);
    render(<CollabPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Merge warm" }, { timeout: 5000 }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Merge warm" })).toBeNull(), { timeout: 5000 });
    expect(screen.getByRole("button", { name: "Try warm" })).toBeTruthy();
    expect(screen.getByText("Ana, merged")).toBeTruthy();
  }, 20_000);

  it("offers to start the project history where there is none", async () => {
    const git = new FakeGit();
    git.initialized = false;
    const ana = start("Ana", git);
    await ana.session.createRoom(FOLDER);
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Start project history" }));
    await screen.findByText("On main, the branch the room follows.");
    expect(git.calls).toContain("init");
  });
});

describe("branches where the history can't be written", () => {
  it("turns the writing controls off, with the reason on hover", async () => {
    const git = new FakeGit();
    git.readOnly = "read-only-folder";
    await git.branches.create("warm");
    const ana = start("Ana", git);
    await ana.session.createRoom(FOLDER);
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    const startButton = await screen.findByRole("button", { name: "Start" });
    expect(startButton.hasAttribute("disabled")).toBe(true);
    expect(startButton.getAttribute("title")).toMatch(/read-only/);
  });

  it("puts what went wrong in plain words", async () => {
    const git = new FakeGit();
    git.initialized = false;
    git.init = async () => {
      throw Object.assign(new Error("author-needed: no user.name"), { code: "author-needed" });
    };
    const ana = start("Ana", git);
    await ana.session.createRoom(FOLDER);
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Start project history" }));
    await screen.findByText(/Give your name first/);
  });
});

describe("thumbnail badges", () => {
  it("redraw the initials of a photo sent to you when you rename yourself", async () => {
    const { ana } = await pair();
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<AssigneeBadge photo={asPhoto("1")} />);
    act(() => ana.session.assign(["1"], ana.session.getView().memberId, null));
    await waitFor(() => expect(screen.getByTitle("Assigned to you").textContent).toBe("A"));
    act(() => ana.session.setProfile({ name: "Zoe Ng", role: "culler" }));
    expect(screen.getByTitle("Assigned to you").textContent).toBe("ZN");
  }, 15_000);

  it("show the stage past Shot and the assignee's initials, as the preferences allow", async () => {
    const { ana, ben } = await pair();
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(
      <>
        <StageBadge photo={asPhoto("1")} />
        <AssigneeBadge photo={asPhoto("1")} />
      </>,
    );
    expect(document.querySelectorAll("[data-badge]")).toHaveLength(0);
    act(() => ana.session.assign(["1"], ben.session.getView().memberId, "editing"));
    await screen.findByTitle("Stage: Culled");
    expect(screen.getByTitle("Assigned to Ben").textContent).toBe("B");
    expect(screen.getByTitle("Stage: Culled").textContent).toBe("Culled");
    // Core shows the short form when the cell's badge row is too narrow.
    expect(screen.getByTitle("Stage: Culled").dataset.short).toBe("Cu");
    expect(screen.getByTitle("Assigned to Ben").dataset.short).toBeUndefined();
    act(() => ana.ports.settings.set("badgeStage", false));
    await waitFor(() => expect(screen.queryByTitle("Stage: Culled")).toBeNull());
    expect(screen.getByTitle("Assigned to Ben")).toBeTruthy();
  }, 15_000);
});
