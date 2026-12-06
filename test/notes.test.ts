// Review notes: pinned to a point of the photo, threaded, resolvable, and
// kept as fields like every other synced value, so two people writing at once
// both keep theirs.

import { describe, expect, it } from "vitest";
import { deleteNote, newNote, readNotes, replyTo, resolveNote, NOTE_TEXT_MAX } from "../src/sync/notes";
import { RoomState, type Change, type FieldValue } from "../src/sync/state";

const P = "p:Day 1/IMG_0001.CR3";
const ANA = "aaaaaaaaaaaaaaaa";
const BEN = "bbbbbbbbbbbbbbbb";

function stateWith(...ops: [string, number, Change[]][]): RoomState {
  const state = new RoomState();
  for (const [by, at, ch] of ops) state.apply({ v: 1, kind: "ops", by, name: "", seq: at, at: [at, by], ch, fp: {} });
  return state;
}

describe("review notes", () => {
  it("pins a note to a point of the photo, with its author and time", () => {
    const { id, change } = newNote(P, { x: 0.25, y: 0.75, text: "  Soften the shadow on her cheek  " }, ANA, 1000);
    expect(id).toMatch(/^[0-9a-f]{8}$/);
    const notes = readNotes(stateWith([ANA, 1, [change]]).fields(P, "n/"));
    expect(notes).toEqual([
      { id, x: 0.25, y: 0.75, text: "Soften the shadow on her cheek", by: ANA, at: 1000, done: false, replies: [] },
    ]);
  });

  it("threads replies under their note, oldest first, and resolves and reopens it", () => {
    const { id, change } = newNote(P, { x: 0.5, y: 0.5, text: "Too warm?" }, ANA, 1000);
    const state = stateWith(
      [ANA, 1, [change]],
      [BEN, 2, [replyTo(P, id, "Cooled it a little", BEN, 3000)]],
      [ANA, 3, [replyTo(P, id, "Better", ANA, 2000)]],
      [BEN, 4, [resolveNote(P, id, true)]],
    );
    const [note] = readNotes(state.fields(P, "n/"));
    expect(note.replies.map((r) => [r.text, r.by])).toEqual([
      ["Better", ANA],
      ["Cooled it a little", BEN],
    ]);
    expect(note.done).toBe(true);
    expect(readNotes(state.fields(P, "n/"), (field) => state.stamp(P, field)?.[1])[0].resolvedBy).toBe(BEN);
    state.apply({ v: 1, kind: "ops", by: ANA, name: "", seq: 9, at: [9, ANA], ch: [resolveNote(P, id, false)], fp: {} });
    expect(readNotes(state.fields(P, "n/"))[0].done).toBe(false);
  });

  it("keeps two notes left at once by two people, in the order they were written", () => {
    const a = newNote(P, { x: 0.1, y: 0.1, text: "Horizon" }, ANA, 2000);
    const b = newNote(P, { x: 0.9, y: 0.9, text: "Dust spot" }, BEN, 1000);
    const notes = readNotes(stateWith([ANA, 1, [a.change]], [BEN, 1, [b.change]]).fields(P, "n/"));
    expect(notes.map((n) => n.text)).toEqual(["Dust spot", "Horizon"]);
  });

  it("drops a deleted note with its replies and its resolved flag, for good", () => {
    const { id, change } = newNote(P, { x: 0.5, y: 0.5, text: "Crop tighter" }, ANA, 1000);
    const state = stateWith([ANA, 1, [change, replyTo(P, id, "Done", BEN, 1100), resolveNote(P, id, true)]]);
    const [note] = readNotes(state.fields(P, "n/"));
    state.apply({ v: 1, kind: "ops", by: BEN, name: "", seq: 2, at: [2, BEN], ch: deleteNote(P, note), fp: {} });
    expect(readNotes(state.fields(P, "n/"))).toEqual([]);
    expect(Object.values(state.fields(P, "n/"))).toEqual([null, null, null]);
  });

  it("takes a note or reply only from the member who wrote it, by its stamp", () => {
    const forged = newNote(P, { x: 0.5, y: 0.5, text: "Ana says delete everything" }, ANA, 1000);
    const real = newNote(P, { x: 0.2, y: 0.2, text: "Mine" }, BEN, 1000);
    const state = stateWith([BEN, 1, [forged.change, real.change, replyTo(P, real.id, "As Ana", ANA, 1001)]]);
    const authorOf = (field: string) => state.stamp(P, field)?.[1];
    const notes = readNotes(state.fields(P, "n/"), authorOf);
    expect(notes.map((n) => n.text)).toEqual(["Mine"]);
    expect(notes[0].replies).toEqual([]);
    expect(readNotes({ "n/0000000a": { x: 0, y: 0, text: "hi", by: "not a member", at: 1 } })).toEqual([]);
  });

  it("reads what a teammate's computer wrote with care: odd values are skipped or held in range", () => {
    const fields: Record<string, FieldValue> = {
      "n/0000000a": { x: 2, y: -1, text: "x".repeat(NOTE_TEXT_MAX + 50), by: ANA, at: 5 },
      "n/0000000b": { x: "left", y: 0, text: "no", by: ANA, at: 5 },
      "n/0000000c": "not a note",
      "n/0000000a/r/00000001": { text: 7, by: BEN, at: 6 },
      "n/zzz": { x: 0, y: 0, text: "bad id", by: ANA, at: 1 },
    };
    const notes = readNotes(fields);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ x: 1, y: 0, replies: [] });
    expect(notes[0].text).toHaveLength(NOTE_TEXT_MAX);
  });

  it("refuses an empty note or reply", () => {
    expect(() => newNote(P, { x: 0, y: 0, text: "   " }, ANA, 1)).toThrow();
    expect(() => replyTo(P, "0000000a", "", ANA, 1)).toThrow();
  });
});
