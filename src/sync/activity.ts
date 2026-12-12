// The activity feed: the ops this computer has taken, its own included, kept
// as who changed what and when, newest first. Each op is kept as the few
// changes its line shows (one per phrase, develop values and note texts left
// out), how many photos it touched and how many phrases it had, and the list
// is capped, so the room's record stays small however big the ops. A member
// joining reads the room's log while catching up, so its feed starts with what
// that log still holds.

import { list, t } from "../i18n";
import type { Change, FieldValue, Op } from "./state";

export interface ActivityEntry {
  by: string;
  seq: number;
  /** When the op was made, by its author's clock. */
  at: number;
  /** One change for each of the first phrases its line shows. */
  ch: Change[];
  /** How many different phrases the op's changes make. */
  phrases: number;
  /** How many photos it changed, and their keys, when few enough to select. */
  photos: number;
  keys: string[];
}

const MAX_ENTRIES = 400;
/** Phrases a line shows before "and N more". */
const SHOWN_PHRASES = 3;
/** The most photos a line keeps the keys of, to select them. */
const MAX_KEYS = 24;
const MAX_TEXT = 120;

/** What the feed needs of a change: develop values and note texts are left
 *  out, a deleted note is told from a new one. */
function slim([entity, field, value]: Change): Change {
  if (field.startsWith("e/")) return [entity, field, null];
  if (field.startsWith("n/")) return [entity, field, value === null || typeof value === "boolean" ? value : true];
  if (typeof value === "string") return [entity, field, value.slice(0, MAX_TEXT)];
  return [entity, field, typeof value === "object" && value !== null ? null : value];
}

const isChange = (v: unknown): v is Change =>
  Array.isArray(v) && v.length === 3 && typeof v[0] === "string" && typeof v[1] === "string";

function isEntry(v: unknown): v is ActivityEntry {
  return (
    typeof v === "object" &&
    v !== null &&
    "by" in v &&
    "seq" in v &&
    "at" in v &&
    "ch" in v &&
    "phrases" in v &&
    "photos" in v &&
    "keys" in v &&
    typeof v.by === "string" &&
    typeof v.seq === "number" &&
    typeof v.at === "number" &&
    typeof v.phrases === "number" &&
    typeof v.photos === "number" &&
    Array.isArray(v.keys) &&
    v.keys.length <= MAX_KEYS &&
    v.keys.every((k) => typeof k === "string") &&
    Array.isArray(v.ch) &&
    v.ch.length <= SHOWN_PHRASES + 1 &&
    v.ch.every(isChange)
  );
}

/** Fields one phrase tells of for every photo an op changed, each photo's
 *  value or not: "rated them" rather than a phrase for each rating. */
const ONE_PHRASE = new Set(["rating", "flag", "label", "stage", "assignee"]);

/** Which phrase a change makes: two changes with one key read the same. */
function phraseKey([entity, field, value]: Change): string {
  // Sharing a branch writes its name, owner and head at once: one phrase.
  if (entity.startsWith("c:branch.")) return field === "deleted" ? `${entity}|deleted` : entity;
  if (entity.startsWith("c:")) return `c|${field}|${JSON.stringify(value)}`;
  if (ONE_PHRASE.has(field)) return field;
  if (field.startsWith("e/")) return "e";
  if (/^n\/[0-9a-f]{8}$/.test(field)) return value === null ? "n-" : "n+";
  if (field.includes("/r/")) return "nr";
  return `${field}|${JSON.stringify(value)}`;
}

/** What the feed keeps of an op. */
export function entryOf(op: Op): ActivityEntry {
  const kept = new Map<string, Change>();
  const photos = new Set<string>();
  const keys = new Set<string>();
  for (const change of op.ch) {
    if (change[0].startsWith("p:")) photos.add(change[0]);
    const key = phraseKey(change);
    keys.add(key);
    const held = kept.get(key);
    const next = slim(change);
    // Photos given different values: kept as null, which reads as "rated them".
    if (held && ONE_PHRASE.has(next[1]) && JSON.stringify(held[2]) !== JSON.stringify(next[2])) kept.set(key, [held[0], held[1], null]);
    else if (!held && kept.size <= SHOWN_PHRASES) kept.set(key, next);
  }
  return {
    by: op.by,
    seq: op.seq,
    at: op.at[0],
    ch: [...kept.values()],
    phrases: keys.size,
    photos: photos.size,
    keys: photos.size <= MAX_KEYS ? [...photos] : [],
  };
}

/** How far apart two ops of a burst may be. */
const BURST_GAP_MS = 30_000;

/** An entry's phrases, by phraseKey, each with its change; null where the
 *  entry holds fewer changes than phrases (a line cut short), or touches
 *  anything but photos. */
function phrasesOf(entry: ActivityEntry): Map<string, Change> | null {
  if (entry.ch.length !== entry.phrases || entry.photos === 0) return null;
  const out = new Map<string, Change>();
  for (const change of entry.ch) {
    if (!change[0].startsWith("p:")) return null;
    out.set(phraseKey(change), change);
  }
  return out;
}

/** The phrases two entries share, a stage move aside; "" for none. */
function kindOf(entry: ActivityEntry): string {
  const phrases = entry.keys.length === entry.photos ? phrasesOf(entry) : null;
  return phrases ? [...phrases.keys()].filter((k) => k !== "stage").sort().join("|") : "";
}

/** One line for a run of entries: their photos, and each phrase once, as one
 *  op changing them all would read. A stage move stays only where every
 *  entry made the same one. */
function merged(run: ActivityEntry[]): ActivityEntry {
  const all = run.map((e) => phrasesOf(e) ?? new Map<string, Change>());
  const ch: Change[] = [];
  for (const key of all[0].keys()) {
    const changes = all.map((m) => m.get(key));
    const first = changes[0];
    if (!first) continue;
    const agree = changes.every((c) => c && JSON.stringify(c[2]) === JSON.stringify(first[2]));
    if (key === "stage" && !agree) continue;
    ch.push(agree ? first : [first[0], first[1], null]);
  }
  const keys = [...new Set(run.flatMap((e) => e.keys))];
  return { ...run[0], ch, phrases: ch.length, photos: keys.length, keys: keys.length <= MAX_KEYS ? keys : [] };
}

/** The feed with each burst in one line: the entries, newest first, where
 *  one member made the same kind of change to one set of photos after
 *  another, each within BURST_GAP_MS of the next, no photo twice. */
export function mergeBursts(entries: readonly ActivityEntry[]): ActivityEntry[] {
  const out: ActivityEntry[] = [];
  let run: ActivityEntry[] = [];
  let seen = new Set<string>();
  const close = () => {
    if (run.length) out.push(run.length === 1 ? run[0] : merged(run));
    run = [];
    seen = new Set();
  };
  for (const entry of entries) {
    const last = run[run.length - 1];
    const kind = kindOf(entry);
    const fits =
      !!last &&
      kind !== "" &&
      kind === kindOf(run[0]) &&
      entry.by === last.by &&
      last.at - entry.at <= BURST_GAP_MS &&
      !entry.keys.some((k) => seen.has(k));
    if (!fits) close();
    run.push(entry);
    for (const k of entry.keys) seen.add(k);
  }
  close();
  return out;
}

const newestFirst = (a: ActivityEntry, b: ActivityEntry) => b.at - a.at || b.seq - a.seq || (a.by < b.by ? 1 : -1);

export class ActivityLog {
  private entries: ActivityEntry[] = [];
  private readonly ids = new Set<string>();
  private readonly max: number;

  constructor(max = MAX_ENTRIES) {
    this.max = max;
  }

  add(op: Op): void {
    if (op.quiet) return;
    const id = `${op.by}/${op.seq}`;
    if (this.ids.has(id)) return;
    this.ids.add(id);
    this.take(entryOf(op));
  }

  private take(entry: ActivityEntry): void {
    this.entries.push(entry);
    this.entries.sort(newestFirst);
    for (const dropped of this.entries.splice(this.max)) this.ids.delete(`${dropped.by}/${dropped.seq}`);
  }

  list(): readonly ActivityEntry[] {
    return this.entries;
  }

  toJSON(): ActivityEntry[] {
    return this.entries;
  }

  static fromJSON(value: unknown): ActivityLog {
    const log = new ActivityLog();
    if (!Array.isArray(value)) return log;
    for (const entry of value.filter(isEntry)) {
      const id = `${entry.by}/${entry.seq}`;
      if (log.ids.has(id)) continue;
      log.ids.add(id);
      log.take(entry);
    }
    return log;
  }
}

/** A photo's file name, from its key ("p:Day 1/IMG_0042.CR3#copy:2"). */
export const photoName = (key: string): string =>
  key.replace(/^p:/, "").replace(/#copy:.*$/, "").split("/").pop() ?? "";

export interface ActivityContext {
  /** This computer's member id: its own changes read "You". */
  me: string;
  nameOf(memberId: string): string;
  collectionName(id: string): string | undefined;
  /** A shared branch's name, by its entity ("c:branch.<id>"). */
  branchName(entity: string): string | undefined;
}

export interface ActivityLine {
  who: string;
  what: string;
  /** The photo's name, "N photos", or "" for a change to no photo. */
  where: string;
  /** The photos it changed, to open one or select several; empty for none,
   *  or too many to keep. */
  photos: string[];
}

export const STAGE_NAMES: Record<string, string> = { shot: "Shot", culled: "Culled", edited: "Edited", exported: "Exported" };

/** Safelight's colour labels, as a line names them. */
export const LABEL_NAMES: Record<string, string> = { red: "red", yellow: "yellow", green: "green", blue: "blue", purple: "purple" };

/** A change that gave the photos different values, in words. */
function mixed(field: string, many: boolean): string {
  if (field === "rating") return many ? t("rated them") : t("rated it");
  if (field === "flag") return many ? t("flagged them") : t("flagged it");
  if (field === "label") return many ? t("labelled them") : t("labelled it");
  if (field === "stage") return many ? t("changed their stages") : t("changed its stage");
  return many ? t("changed who they're sent to") : t("changed who it's sent to");
}

/** A change in words; `many` when the op changed several photos. */
function phrase(change: Change, ctx: ActivityContext, many: boolean): string | null {
  const [entity, field, value] = change;
  const is = (v: FieldValue) => value === v;
  if (entity.startsWith("c:branch.")) {
    const name = { name: ctx.branchName(entity) ?? t("a branch") };
    if (field === "name") return t("shared the branch “{name}”", name);
    if (field === "head") return t("updated the branch “{name}”", name);
    if (field === "deleted" && is(true)) return t("stopped sharing the branch “{name}”", name);
    return null;
  }
  if (entity.startsWith("c:")) {
    if (field === "name") return t("named a team collection “{name}”", { name: String(value) });
    if (field === "deleted" && is(true)) return t("deleted a team collection");
    return null;
  }
  if (ONE_PHRASE.has(field) && value === null) return mixed(field, many);
  if (field === "rating") {
    if (value === 0) return many ? t("cleared their ratings") : t("cleared its rating");
    const stars = { stars: String(value) };
    return many ? t("rated them ★{stars}", stars) : t("rated it ★{stars}", stars);
  }
  if (field === "flag") {
    if (is("pick")) return many ? t("picked them") : t("picked it");
    if (is("reject")) return many ? t("rejected them") : t("rejected it");
    return many ? t("unflagged them") : t("unflagged it");
  }
  if (field === "label") {
    if (is("none")) return many ? t("cleared their labels") : t("cleared its label");
    const colour = String(value);
    const label = { label: Object.hasOwn(LABEL_NAMES, colour) ? t(LABEL_NAMES[colour]) : colour };
    return many ? t("labelled them {label}", label) : t("labelled it {label}", label);
  }
  if (field.startsWith("kw/")) {
    const keyword = { keyword: field.slice(3) };
    return is(true) ? t("added “{keyword}”", keyword) : t("removed “{keyword}”", keyword);
  }
  if (field === "stage") {
    const named = STAGE_NAMES[String(value)];
    const stage = { stage: named ? t(named) : String(value) };
    return many ? t("moved them to {stage}", stage) : t("moved it to {stage}", stage);
  }
  if (field === "assignee") {
    if (value === "") return many ? t("took them off everyone's list") : t("took it off everyone's list");
    if (value === ctx.me) return many ? t("sent them to you") : t("sent it to you");
    const name = { name: ctx.nameOf(String(value)) };
    return many ? t("sent them to {name}", name) : t("sent it to {name}", name);
  }
  if (field.startsWith("e/")) return many ? t("changed their edits") : t("changed its edit");
  if (field.startsWith("col/")) {
    const name = { name: ctx.collectionName(field.slice(4)) ?? t("a team collection") };
    if (is(true)) return many ? t("added them to {name}", name) : t("added it to {name}", name);
    return many ? t("took them out of {name}", name) : t("took it out of {name}", name);
  }
  if (/^n\/[0-9a-f]{8}$/.test(field)) return value === null ? t("deleted a note") : t("left a note");
  if (field.includes("/r/")) return t("replied to a note");
  if (field.endsWith("/done")) return is(true) ? t("resolved a note") : t("reopened a note");
  return null;
}

/** "Ana", "Ana and Ben", "Ana, Ben and Cara", in English: for undo's step
 *  names, which are saved with the edit. */
export function listed(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "");
}

/** The notice a member coming back gets: who changed how many photos while
 *  it was away. */
export function caughtUpWords(names: string[], photos: number): string {
  if (photos === 0) return t("Caught up with what {names} changed while you were away.", { names: list(names) });
  return t("Caught up: {names} changed {count} photos while you were away.", { names: list(names), count: photos });
}

export function describeActivity(entry: ActivityEntry, ctx: ActivityContext): ActivityLine {
  const phrases: string[] = [];
  for (const change of entry.ch) {
    const words = phrase(change, ctx, entry.photos > 1);
    if (words && !phrases.includes(words)) phrases.push(words);
  }
  const more = Math.max(entry.phrases, phrases.length) - SHOWN_PHRASES;
  const joined = (shown: string[]) => (shown.length ? shown.reduce((earlier, later) => t("{earlier}, {later}", { earlier, later })) : "");
  const what = more > 0 ? t("{phrases} and {count} more", { phrases: joined(phrases.slice(0, SHOWN_PHRASES)), count: more }) : joined(phrases);
  return {
    who: entry.by === ctx.me ? t("You") : ctx.nameOf(entry.by),
    what,
    where:
      entry.photos === 1 && entry.keys[0] ? photoName(entry.keys[0]) : entry.photos > 1 ? t("{count} photos", { count: entry.photos }) : "",
    photos: entry.keys,
  };
}
