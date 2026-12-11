// @vitest-environment jsdom
// The panel, driven like a person would: make a room in a shared folder, see
// the room, a teammate's presence, the photo's stage and "being edited by",
// make a team collection, and leave through the app's own confirmation.

import { webcrypto } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CollabSession } from "../src/app/session";
import { initRuntime } from "../src/rt";
import { CollabPanel } from "../src/ui/CollabPanel";
import { PresenceBar } from "../src/ui/PresenceBar";
import nodeDataChannel from "node-datachannel";
import { RTCPeerConnection } from "node-datachannel/polyfill";
import { adaptPeer } from "../src/realtime/rtc-adapter";
import type { CreatePeer } from "../src/realtime/mesh";
import type { AppPorts } from "../src/app/ports";
import { ago, linkLabel, linkTitle } from "../src/ui/format";
import { confirmed, fakeHost, fakeUi } from "./support/fake-ui";
import { portsRig, publicSockets } from "./support/ports";

afterAll(() => nodeDataChannel.cleanup());

beforeAll(() => {
  if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
});

let shared: string;
const sessions: CollabSession[] = [];
beforeEach(() => {
  shared = mkdtempSync(join(tmpdir(), "studio-collab-panel-"));
  confirmed.titles = [];
  confirmed.answer = true;
});
afterEach(async () => {
  cleanup();
  await Promise.all(sessions.splice(0).map((s) => s.dispose()));
  rmSync(shared, { recursive: true, force: true });
});

function start(name: string, createPeer: CreatePeer | null = null, onEditStored?: AppPorts["onEditStored"]) {
  const rig = portsRig(name, shared);
  rig.ports.createPeer = createPeer;
  if (onEditStored) rig.ports.onEditStored = onEditStored;
  rig.ports.meshTiming = { gatherMs: 1000, connectMs: 3000, helloEveryMs: 200 };
  rig.settings.set("realtime", { publicSignalling: false, turn: null });
  const session = new CollabSession(rig.ports);
  sessions.push(session);
  session.start();
  return { ...rig, session };
}

describe("CollabPanel", () => {
  it("makes a room in a shared folder and shows it", async () => {
    const ana = start("Ana");
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    expect(screen.getByRole("button", { name: "Create room" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Create room" }).getAttribute("title")).toMatch(
      /each computer keeps its own catalogue and project history/i,
    );
    expect(screen.queryByText(/its own catalogue/)).toBeNull();
    expect(screen.queryByText(/keeps the same on every computer/)).toBeNull();
    expect(screen.getByRole("button", { name: "Choose folder…" }).getAttribute("title")).toMatch(/keeps the same on every computer/);
    fireEvent.click(screen.getByRole("button", { name: "Choose folder…" }));
    await screen.findByRole("button", { name: "Shared" });
    fireEvent.click(screen.getByRole("button", { name: "Create room" }));
    await screen.findByText("Nobody else has been heard from yet.");
    expect(screen.getByRole("heading", { name: "Room" })).toBeTruthy();
    const how = screen.getByText("Shared folder: Shared");
    expect(how.getAttribute("title")).toBe("It keeps the record; through it, changes take seconds to minutes.");
    expect(how.parentElement?.style.overflowWrap).toBe("anywhere");
    expect(how.parentElement?.style.minWidth).toBe("0px");
    // An inline span in a plain div sits on the div's 16px/24px strut, so its
    // wrapped lines come out double-spaced; a column flex box makes the span a
    // block with its own line height.
    expect(how.parentElement?.style.display).toBe("flex");
    expect(how.parentElement?.style.flexDirection).toBe("column");
    expect(screen.getByRole("button", { name: "Copy room code" })).toBeTruthy();
  });

  it("insets its content 12px, as core panels and sibling extensions do", () => {
    const ana = start("Ana");
    initRuntime(React, fakeUi, ana.session, fakeHost);
    const { container, unmount } = render(<CollabPanel />);
    expect((container.firstElementChild as HTMLElement).style.padding).toBe("12px");
    unmount();
    const side = start("Side");
    side.ports.isMainWindow = false;
    const other = new CollabSession(side.ports);
    sessions.push(other);
    initRuntime(React, fakeUi, other, fakeHost);
    const second = render(<CollabPanel />);
    expect(screen.getByText(/runs in the main window/)).toBeTruthy();
    expect((second.container.firstElementChild as HTMLElement).style.padding).toBe("12px");
  });

  it("explains the room code and relay address in tooltips, not lines of text", () => {
    const ana = start("Ana");
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Join a room" }));
    expect(screen.queryByText("Ask whoever made the room for its code.")).toBeNull();
    expect(screen.getByLabelText("Room code").getAttribute("title")).toBe("Ask whoever made the room for its code.");
    fireEvent.click(screen.getByRole("button", { name: "Relay" }));
    expect(screen.queryByText(/The relay your studio runs/)).toBeNull();
    expect(screen.getByLabelText("Relay address").getAttribute("title")).toMatch(/^The relay your studio runs/);
  });

  it("offers a teammate's waiting edit with the reason in the button's tooltip", async () => {
    const ana = start("Ana");
    const code = await ana.session.createRoom(FOLDER);
    let stored: (photoId: string) => void = () => {};
    const ben = start("Ben", null, (cb) => ((stored = cb), () => {}));
    await ben.session.joinRoom(code, FOLDER);
    ana.catalog.editing = "1";
    ana.where.now = { module: "develop", developPhotoId: "1", photoId: "1", selectedIds: ["1"] };
    ana.where.fire();
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    ben.catalog.edit("1", { exposure: 1 });
    stored("1");
    await screen.findByText("Ben changed this photo's edit.", {}, { timeout: 5000 });
    expect(screen.getByRole("button", { name: "Apply their edit" }).getAttribute("title")).toBe(
      "Otherwise it is applied when you leave the photo",
    );
  }, 10_000);

  it("shows a teammate, the photo's stage and who is editing it", async () => {
    const ana = start("Ana");
    const code = await ana.session.createRoom({ transport: "folder", folderToken: "shared", folderLabel: "Shared" });
    const ben = start("Ben");
    await ben.session.joinRoom(code, { transport: "folder", folderToken: "shared", folderLabel: "Shared" });
    ben.where.now = { module: "develop", developPhotoId: "1", photoId: "1", selectedIds: ["1"] };
    ben.where.fire();

    ana.where.now = { module: "library", developPhotoId: null, photoId: "1", selectedIds: ["1"] };
    ana.where.fire();
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(
      <>
        <PresenceBar />
        <CollabPanel />
      </>,
    );
    await waitFor(() => expect(screen.getByText("Being edited by Ben")).toBeTruthy(), { timeout: 5000 });
    expect(screen.getAllByText(/editing IMG_0001\.CR3/).length).toBeGreaterThan(0);
    const doing = screen.getAllByText(/editing IMG_0001\.CR3/).find((el) => el.hasAttribute("data-truncate"));
    expect(doing?.getAttribute("title")).toBe(doing?.textContent);

    fireEvent.click(screen.getByRole("button", { name: "Edited" }));
    await waitFor(() => expect(ben.session.photoInfo("1")?.stage).toBe("edited"), { timeout: 5000 });
  });

  it("marks who is here with the kit's ColourMark, filled while they edit (#369)", async () => {
    const ana = start("Ana");
    const code = await ana.session.createRoom(FOLDER);
    const ben = start("Ben");
    await ben.session.joinRoom(code, FOLDER);
    ben.where.now = { module: "develop", developPhotoId: "1", photoId: "1", selectedIds: ["1"] };
    ben.where.fire();
    ana.where.now = { module: "library", developPhotoId: null, photoId: "1", selectedIds: ["1"] };
    ana.where.fire();
    initRuntime(React, fakeUi, ana.session, fakeHost);
    const { container } = render(
      <>
        <PresenceBar />
        <CollabPanel />
      </>,
    );
    await screen.findByText("Being edited by Ben", {}, { timeout: 5000 });
    const marks = [...container.querySelectorAll("[data-mark]")].map((m) => [m.getAttribute("data-mark"), m.getAttribute("data-filled")]);
    expect(marks).toEqual([
      ["var(--color-label-yellow)", "true"],
      ["var(--color-label-green)", "true"],
    ]);
  });

  it("makes a team collection and adds the selected photo", async () => {
    const ana = start("Ana");
    await ana.session.createRoom({ transport: "folder", folderToken: "shared", folderLabel: "Shared" });
    ana.where.now = { module: "library", developPhotoId: null, photoId: "2", selectedIds: ["2"] };
    ana.where.fire();
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    fireEvent.change(screen.getByLabelText("New collection name"), { target: { value: "Album" } });
    fireEvent.click(screen.getByRole("button", { name: "New" }));
    await screen.findByText("Album");
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(ana.session.photoInfo("2")?.collections.length).toBe(1));
  });

  it("leaves the room only after the app's own confirmation", async () => {
    const ana = start("Ana");
    await ana.session.createRoom({ transport: "folder", folderToken: "shared", folderLabel: "Shared" });
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    confirmed.answer = false;
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Leave room" })));
    expect(confirmed.titles).toEqual(["Leave room"]);
    expect(ana.session.getView().room).not.toBeNull();
    confirmed.answer = true;
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Leave room" })));
    await screen.findByRole("button", { name: "Create room" });
  });

  it("sets its small type through the kit's Text, at core's sizes and in its tones", async () => {
    const ana = start("Ana");
    const code = await ana.session.createRoom(FOLDER);
    const ben = start("Ben");
    await ben.session.joinRoom(code, FOLDER);
    ben.where.now = { module: "develop", developPhotoId: "1", photoId: "1", selectedIds: ["1"] };
    ben.where.fire();
    ana.where.now = { module: "library", developPhotoId: null, photoId: "1", selectedIds: ["1"] };
    ana.where.fire();
    initRuntime(React, fakeUi, ana.session, fakeHost);
    const { container } = render(
      <>
        <PresenceBar />
        <CollabPanel />
      </>,
    );
    const edited = await screen.findByText("Being edited by Ben", {}, { timeout: 5000 });
    expect(edited.dataset).toMatchObject({ tone: "warning", size: "xs" });
    expect(screen.getByText("Shared folder: Shared").dataset).toMatchObject({ tone: "secondary", size: "xs" });
    expect(screen.getByText(/^Last change from the team:/).dataset).toMatchObject({ tone: "muted", size: "xs" });
    const roomId = screen.getByText(/^Room id /);
    expect(roomId.dataset).toMatchObject({ tone: "muted", size: "xs", mono: "", selectable: "" });
    expect(roomId.parentElement?.style).toMatchObject({ overflowWrap: "anywhere", display: "flex", flexDirection: "column" });
    for (const name of screen.getAllByText("Ben").filter((e) => e.tagName !== "OPTION")) expect(name.dataset).toMatchObject({ tone: "primary", size: "sm" });
    expect(screen.getByText("via folder, slower").dataset).toMatchObject({ tone: "muted", size: "xs" });
    expect(container.querySelector("[style*='font-size']")).toBeNull();
    expect(container.querySelector("[style*='font-family']")).toBeNull();
  });

  it("breaks a room id too long for its line at the middle, not before its last character", async () => {
    const ana = start("Ana");
    await ana.session.createRoom(FOLDER);
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    const id = ana.session.getView().roomId;
    const text = await screen.findByText(/^Room id /);
    expect(text.textContent).toBe(`Room id ${id}`);
    const breaks = text.querySelectorAll("wbr");
    expect(breaks).toHaveLength(1);
    expect(breaks[0].previousSibling?.textContent).toBe(id.slice(0, Math.ceil(id.length / 2)));
  });

  it("puts a relay address that isn't https in the danger tone", () => {
    const ana = start("Ana");
    initRuntime(React, fakeUi, ana.session, fakeHost);
    const { container } = render(<CollabPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Relay" }));
    fireEvent.change(screen.getByLabelText("Relay address"), { target: { value: "http://relay.example" } });
    expect(screen.getByText("The address must start with https://").dataset).toMatchObject({ tone: "danger", size: "xs" });
    expect(container.querySelector("[style*='font-size']")).toBeNull();
  });

  it("puts a failed join's problem in the danger tone at the kit's size", async () => {
    const ana = start("Ana");
    initRuntime(React, fakeUi, ana.session, fakeHost);
    const { container } = render(<CollabPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Join a room" }));
    fireEvent.change(screen.getByLabelText("Room code"), { target: { value: "slc1-nope" } });
    fireEvent.click(screen.getByRole("button", { name: "Choose folder…" }));
    await screen.findByRole("button", { name: "Shared" });
    fireEvent.click(screen.getByRole("button", { name: "Join room" }));
    const problem = await screen.findByText(/isn't a room code/);
    expect(problem.dataset).toMatchObject({ tone: "danger", size: "sm" });
    expect(container.querySelector("[style*='font-size']")).toBeNull();
  });

  it("puts the pop-out note in the kit's Text", () => {
    const rig = portsRig("Ana", shared);
    const session = new CollabSession({ ...rig.ports, isMainWindow: false });
    sessions.push(session);
    initRuntime(React, fakeUi, session, fakeHost);
    render(<CollabPanel />);
    expect(screen.getByText(/runs in the main window/).dataset).toMatchObject({ tone: "secondary", size: "xs" });
  });

  it("says it runs in the main window when opened in a pop-out", () => {
    const rig = portsRig("Ana", shared);
    const session = new CollabSession({ ...rig.ports, isMainWindow: false });
    sessions.push(session);
    initRuntime(React, fakeUi, session, fakeHost);
    render(<CollabPanel />);
    expect(screen.getByText(/runs in the main window/)).toBeTruthy();
  });
});

const realPeer: CreatePeer = (config) => adaptPeer(new RTCPeerConnection(config));
const FOLDER = { transport: "folder", folderToken: "shared", folderLabel: "Shared" } as const;

describe("how long ago", () => {
  it("counts whole minutes gone by, so a minute and a half isn't two", () => {
    const now = 1_000_000;
    expect(ago(now - 3_000, now)).toBe("just now");
    expect(ago(now - 75_000, now)).toBe("75 s ago");
    expect(ago(now - 100_000, now)).toBe("1 min ago");
    expect(ago(now - 150_000, now)).toBe("2 min ago");
    expect(ago(now - 89 * 60_000, now)).toBe("89 min ago");
    expect(ago(now - 150 * 60_000, now)).toBe("2 h ago");
  });
});

describe("the path each teammate is on", () => {
  it("is put in words", () => {
    expect(linkLabel({ link: "direct", rttMs: 12, connecting: false })).toBe("direct, 12 ms");
    expect(linkLabel({ link: "direct", rttMs: null, connecting: false })).toBe("direct");
    expect(linkLabel({ link: "relay", rttMs: null, connecting: false })).toBe("relay");
    expect(linkLabel({ link: "folder", rttMs: null, connecting: false })).toBe("via folder, slower");
    expect(linkLabel({ link: "folder", rttMs: null, connecting: true })).toBe("via folder, slower (connecting directly…)");
  });

  it("says on hover why a teammate isn't connected directly", () => {
    const m = { name: "Ben", link: "folder", rttMs: null, connecting: false, directFailed: false } as const;
    expect(linkTitle({ ...m, link: "direct", rttMs: 12 })).toBe("Connected directly to Ben: changes arrive at once.");
    expect(linkTitle({ ...m, connecting: true })).toBe("Trying to connect directly to Ben. Until then, changes go through the shared folder, which is slower.");
    expect(linkTitle({ ...m, directFailed: true })).toBe(
      "Couldn't connect directly to Ben: a firewall or the network between you may block it. Changes go through the shared folder, which is slower, and it keeps trying. A TURN server in the settings can get through such networks.",
    );
    expect(linkTitle({ ...m, link: "relay" })).toBe("Not connected directly to Ben: changes go through the relay, which is slower.");
  });

  it("shows direct, with its round trip, once teammates connect", async () => {
    const ana = start("Ana", realPeer);
    const code = await ana.session.createRoom(FOLDER);
    const ben = start("Ben", realPeer);
    await ben.session.joinRoom(code, FOLDER);
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    await waitFor(() => expect(screen.getByText(/^direct, \d+ ms$/)).toBeTruthy(), { timeout: 15_000 });
  }, 20_000);

  it("shows the folder when a direct connection can't be made", async () => {
    const ana = start("Ana");
    const code = await ana.session.createRoom(FOLDER);
    const ben = start("Ben");
    await ben.session.joinRoom(code, FOLDER);
    ben.where.now = { module: "library", developPhotoId: null, photoId: "1", selectedIds: ["1"] };
    ben.where.fire();
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    await waitFor(() => expect(screen.getByText("via folder, slower")).toBeTruthy(), { timeout: 5000 });
    expect(screen.getByText("via folder, slower").getAttribute("title")).toBe(
      "Not connected directly to Ben: changes go through the shared folder, which is slower.",
    );
  });

  it("keeps the internet switch and a TURN server in the settings", async () => {
    const ana = start("Ana", realPeer);
    await ana.session.createRoom(FOLDER);
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    const internet = await screen.findByText("Find teammates over the internet");
    expect(internet.getAttribute("title")).toMatch(/^Teammates connect directly.*Off, they find each other through the shared folder, which is slower\.$/);
    expect(screen.getByLabelText("Find teammates over the internet")).toBeTruthy();
    expect(screen.queryByText(/sealed notes on public/)).toBeNull();
    fireEvent.click(internet);
    await waitFor(() => expect(ana.settings.get("realtime")).toMatchObject({ publicSignalling: true }));
    await waitFor(() => expect(publicSockets).toEqual(expect.arrayContaining(["wss://relay.damus.io", "wss://tracker.openwebtorrent.com"])));
    const turn = await screen.findByLabelText("TURN server", {}, { timeout: 5000 });
    expect(turn.getAttribute("title")).toBe("For networks that block direct connections, if your studio runs one: turn: or turns: address.");
    expect(screen.queryByText(/block direct connections/)).toBeNull();
    fireEvent.change(turn, { target: { value: "turns:turn.example:5349" } });
    fireEvent.change(screen.getByLabelText("TURN user name"), { target: { value: "studio" } });
    fireEvent.change(screen.getByLabelText("TURN password"), { target: { value: "pw" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(ana.settings.get("realtime")).toMatchObject({ turn: { url: "turns:turn.example:5349", username: "studio", credential: "pw" } }),
    );
  });
});
