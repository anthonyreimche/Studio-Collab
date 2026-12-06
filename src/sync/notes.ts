// Review notes: a note pinned to a point of a photo, with replies under it,
// resolved or open. Each part is its own field on the photo, so two people
// leaving notes or replies at once both keep theirs:
//
//   n/<note>              { x, y, text, by, at }, or null once deleted
//   n/<note>/r/<reply>    { text, by, at }
//   n/<note>/done         true while resolved
//
// x and y are 0 to 1 across the original image (source UV), so a pin stays on
// the same part of the photo through crop, zoom and straighten.

import type { Change, FieldValue } from "./state";

export const NOTE_TEXT_MAX = 2000;

export interface NoteReply {
  id: string;
  text: string;
  by: string;
  at: number;
}

export interface ReviewNote {
  id: string;
  x: number;
  y: number;
  text: string;
  by: string;
  /** When it was written, by its author's clock. */
  at: number;
  done: boolean;
  /** Who resolved it, where it is resolved and that is known. */
  resolvedBy?: string;
  replies: NoteReply[];
}

const ID = "[0-9a-f]{8}";
const MEMBER = /^[0-9a-f]{16}$/;
const ROOT = new RegExp(`^n/(${ID})$`);
const REPLY = new RegExp(`^n/(${ID})/r/(${ID})$`);
const DONE = new RegExp(`^n/(${ID})/done$`);

const randomId = () => [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join("");
const clamp01 = (n: number) => Math.min(Math.max(n, 0), 1);

function cleanText(text: string): string {
  const out = text.trim().slice(0, NOTE_TEXT_MAX);
  if (!out) throw new Error("A note needs some words");
  return out;
}

const isObject = (v: FieldValue | undefined): v is { [key: string]: FieldValue } =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: FieldValue | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** A note's or reply's text, author and time; null where the author isn't a
 *  member id, or isn't the member who wrote the field (`writer`), when
 *  that is known. */
function readWritten(v: FieldValue | undefined, writer: string | undefined): { text: string; by: string; at: number } | null {
  if (!isObject(v) || typeof v.text !== "string" || typeof v.by !== "string" || !finite(v.at)) return null;
  if (!MEMBER.test(v.by) || (writer !== undefined && writer !== v.by)) return null;
  const text = v.text.trim().slice(0, NOTE_TEXT_MAX);
  return text ? { text, by: v.by, at: v.at } : null;
}

/** The notes the fields of a photo hold (its "n/" fields), oldest first.
 *  `authorOf` names the member who wrote a field, from its register's stamp:
 *  a note or reply claiming another author is left out. */
export function readNotes(fields: Record<string, FieldValue>, authorOf: (field: string) => string | undefined = () => undefined): ReviewNote[] {
  const notes = new Map<string, ReviewNote>();
  for (const [field, value] of Object.entries(fields)) {
    const id = ROOT.exec(field)?.[1];
    const written = id ? readWritten(value, authorOf(field)) : null;
    if (!id || !written || !isObject(value) || !finite(value.x) || !finite(value.y)) continue;
    notes.set(id, { id, x: clamp01(value.x), y: clamp01(value.y), ...written, done: false, replies: [] });
  }
  for (const [field, value] of Object.entries(fields)) {
    const reply = REPLY.exec(field);
    const note = reply ? notes.get(reply[1]) : undefined;
    const written = note ? readWritten(value, authorOf(field)) : null;
    if (reply && note && written) note.replies.push({ id: reply[2], ...written });
    const done = DONE.exec(field);
    const resolved = done ? notes.get(done[1]) : undefined;
    if (resolved) resolved.done = value === true;
    const resolver = resolved?.done ? authorOf(field) : undefined;
    if (resolved && resolver) resolved.resolvedBy = resolver;
  }
  const byTime = <T extends { at: number; id: string }>(a: T, b: T) => a.at - b.at || (a.id < b.id ? -1 : 1);
  for (const note of notes.values()) note.replies.sort(byTime);
  return [...notes.values()].sort(byTime);
}

/** A new note on the photo `key` names. */
export function newNote(
  key: string,
  at: { x: number; y: number; text: string },
  by: string,
  now: number,
): { id: string; change: Change } {
  const id = randomId();
  const value = { x: clamp01(at.x), y: clamp01(at.y), text: cleanText(at.text), by, at: now };
  return { id, change: [key, `n/${id}`, value] };
}

export function replyTo(key: string, noteId: string, text: string, by: string, now: number): Change {
  return [key, `n/${noteId}/r/${randomId()}`, { text: cleanText(text), by, at: now }];
}

export const resolveNote = (key: string, noteId: string, done: boolean): Change => [key, `n/${noteId}/done`, done];

/** Delete a note: its text, every reply and its resolved flag, so nothing
 *  of it stays in the room. */
export const deleteNote = (key: string, note: Pick<ReviewNote, "id" | "replies">): Change[] => [
  [key, `n/${note.id}`, null],
  ...note.replies.map((r): Change => [key, `n/${note.id}/r/${r.id}`, null]),
  [key, `n/${note.id}/done`, null],
];
