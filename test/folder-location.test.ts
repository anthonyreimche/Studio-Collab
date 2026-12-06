// Where a room lives in the shared folder: a hidden ".studio-collab" folder from
// 1.1.0, so a room kept inside the shoot folder is never listed as photos; a room
// made by 1.0.x, in "studio-collab", is still joined where it is, so a team on
// both versions meets.

import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FolderTransport } from "../src/transport/folder";
import type { ReceivedEntry, TransportSink } from "../src/transport/types";
import { nodeFolder } from "./support/node-folder";

const ROOM = "0123456789abcdef0123456789abcdef";
const ANA = "aaaaaaaaaaaaaaaa";
const BEN = "bbbbbbbbbbbbbbbb";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "studio-collab-where-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const hidden = (member: string) => join(dir, ".studio-collab", ROOM, "members", member);
const legacy = (member: string) => join(dir, "studio-collab", ROOM, "members", member);

function heard(): { entries: ReceivedEntry[]; sink: TransportSink } {
  const entries: ReceivedEntry[] = [];
  return { entries, sink: { entries: (batch) => void entries.push(...batch), presence: () => {}, status: () => {} } };
}

let clock = 0;
const transport = (member: string) =>
  new FolderTransport({ root: nodeFolder(dir), roomId: ROOM, memberId: member, pollMs: 0, now: () => clock });

describe("the room's folder", () => {
  it("is hidden for a new room, and nothing is made where 1.0.x put rooms", async () => {
    const ana = transport(ANA);
    await ana.start(heard().sink);
    await ana.publish(["s1.one"]);
    await ana.stop();

    expect(readdirSync(hidden(ANA))).toEqual(["ops-000001.log"]);
    expect(existsSync(join(dir, "studio-collab"))).toBe(false);
  });

  it("is the one 1.0.x made, when the room is there", async () => {
    mkdirSync(legacy(BEN), { recursive: true });
    writeFileSync(join(legacy(BEN), "ops-000001.log"), "s1.from-ben\n");
    const ana = transport(ANA);
    const got = heard();

    await ana.start(got.sink);
    await ana.publish(["s1.from-ana"]);
    await ana.stop();

    expect(got.entries.map((e) => e.data)).toEqual(["s1.from-ben"]);
    expect(readdirSync(legacy(ANA))).toEqual(["ops-000001.log"]);
    expect(existsSync(join(dir, ".studio-collab"))).toBe(false);
  });

  it("reads a teammate on 1.0.x who joined a room 1.1.0 made, looking again every 30 s", async () => {
    const ana = transport(ANA);
    const got = heard();
    await ana.start(got.sink);
    mkdirSync(legacy(BEN), { recursive: true });
    writeFileSync(join(legacy(BEN), "ops-000001.log"), "s1.from-ben\n");

    clock += 29_000;
    await ana.poll();
    expect(got.entries.map((e) => e.data)).not.toContain("s1.from-ben");
    clock += 2_000;
    await ana.poll();
    await ana.stop();

    expect(got.entries.map((e) => e.data)).toContain("s1.from-ben");
  });

  it("stays where this member already writes when the other folder turns up", async () => {
    const first = transport(ANA);
    await first.start(heard().sink);
    await first.publish(["s1.one"]);
    await first.stop();
    mkdirSync(legacy(BEN), { recursive: true });

    const again = transport(ANA);
    await again.start(heard().sink);
    await again.publish(["s1.two"]);
    await again.stop();

    expect(readdirSync(hidden(ANA))).toEqual(["ops-000001.log"]);
    expect(existsSync(legacy(ANA))).toBe(false);
  });
});
