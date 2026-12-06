// Several computers may open one shared shoot folder. Before a room syncs
// anything, the session asks Safelight to keep the project's catalogue and
// history on this computer, so each computer writes only its own and the room
// carries the team's changes.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CollabSession } from "../src/app/session";
import { portsRig, type PortsRig } from "./support/ports";

let shared: string;
const sessions: CollabSession[] = [];
beforeEach(() => {
  shared = mkdtempSync(join(tmpdir(), "studio-collab-keep-"));
});
afterEach(async () => {
  await Promise.all(sessions.splice(0).map((s) => s.dispose()));
  rmSync(shared, { recursive: true, force: true });
});

async function rig(name: string): Promise<PortsRig & { session: CollabSession }> {
  const made = portsRig(name, shared);
  made.settings.set("realtime", { publicSignalling: false, turn: null });
  const session = new CollabSession(made.ports);
  sessions.push(session);
  session.start();
  await session.restart();
  return { ...made, session };
}

const FOLDER = { transport: "folder", folderToken: "shared", folderLabel: "Shared" } as const;

describe("a room keeps the project's catalogue on this computer", () => {
  it("before it makes the room's folder or syncs anything", async () => {
    const ana = await rig("Ana");

    await ana.session.createRoom(FOLDER);

    expect(ana.keep.asked).toEqual([false]);
    expect(ana.session.getView().phase).toBe("running");
  });

  it("when joining, and each time the room starts on its project again", async () => {
    const ana = await rig("Ana");
    const code = await ana.session.createRoom(FOLDER);
    const ben = await rig("Ben");

    await ben.session.joinRoom(code, FOLDER);
    expect(ben.keep.asked.length).toBe(1);
    await ben.session.restart();

    expect(ben.keep.asked.length).toBe(2);
  });

  it("stops with the reason, syncing nothing, when it can't be kept", async () => {
    const ana = await rig("Ana");
    ana.keep.answer = () => Promise.reject(new Error("The disk is full."));

    await ana.session.createRoom(FOLDER);

    expect(ana.session.getView().phase).toBe("problem");
    expect(ana.session.getView().problem).toMatch(/The disk is full\./);
    expect(ana.session.getView().problem).toMatch(/this computer/);
  });

  it("runs where Safelight has no data folder to keep it in", async () => {
    const ana = await rig("Ana");
    ana.keep.answer = async () => false;

    await ana.session.createRoom(FOLDER);

    expect(ana.session.getView().phase).toBe("running");
  });
});
