// Between the catalogue and the room. A photo's key is its path in the open
// project ("p:Day 1/IMG_0042.CR3"); its fingerprint (name, size, capture time)
// finds it again where another member opened the shared tree at another level.
// A photo's room value for a field is the newest any of its keys holds.
// Outgoing: whatever the catalogue holds that the room's state doesn't
// becomes a change. Incoming: whatever the room's state holds that the
// catalogue doesn't is written to it. Comparing values both ways is what keeps
// a value written here from coming back as a new change. A develop edit sends
// only what changed since it was last read or written here, because the room
// is ahead of the catalogue while a teammate's edit waits. An extension value
// the photo shows by default is the same as none, and one its extension works
// out for each photo (computed) is never synced: neither is anyone's change.
// While this member is on a side branch of the project history, sync pauses
// both ways; on coming back the room's values win.

import type { ColorLabel, EditState, ExifData, FlagStatus, CatalogPhoto, DevelopParams } from "../safelight";
import { newer, type ChangeStamp } from "./clock";
import type { Engine } from "./engine";
import type { Applied, Change, FieldValue } from "./state";

export const STAGES = ["shot", "culled", "edited", "exported"] as const;
export type Stage = (typeof STAGES)[number];

export type SyncedPhoto = Pick<
  CatalogPhoto,
  "id" | "filename" | "relPath" | "fileSize" | "rating" | "flag" | "colorLabel" | "keywords" | "copyOf" | "copyName"
> & { exif: Pick<ExifData, "dateTimeOriginal" | "subSecTimeOriginal"> };

export interface CatalogPort {
  photos(): readonly SyncedPhoto[];
  onPhotosChange(listener: () => void): () => void;
  setRating(id: string, rating: number): Promise<void>;
  setFlag(id: string, flag: FlagStatus): Promise<void>;
  setColorLabel(id: string, label: ColorLabel): Promise<void>;
  addKeyword(id: string, keyword: string): Promise<void>;
  removeKeyword(id: string, keyword: string): Promise<void>;
  getEditState(id: string): Promise<EditState | null>;
  putEditState(state: EditState): Promise<void>;
  /** The photo's look under its stored cursor: the as-shot defaults for one
   *  never edited (api.catalog.getLook). */
  getLook(id: string): Promise<EditSnapshot>;
  /** The photo open in Develop, in any window, or null. */
  editingPhotoId(): string | null;
  /** When the photo's edit last changed; undefined for a photo never edited
   *  (or with every step undone), which may still hold a step of the
   *  defaults from being opened in Develop (api.catalog.editedAt). */
  editedAt?(id: string): number | undefined;
  /** Make the catalogue writes `run` makes one undo step (api.catalog.groupUndo). */
  groupUndo?<T>(label: string, run: () => Promise<T>): Promise<T>;
  /** An extension value's default, by its qualified key ("{stageId}.{key}"),
   *  which a photo whose bag holds no value for it has (api.params.get). */
  bagDefault?(qualifiedKey: string): unknown;
  /** Whether the extension works the value out for each photo rather than
   *  the person setting it (api.params.get(key).computed): never an edit. */
  isComputed?(qualifiedKey: string): boolean;
}

export interface CatalogSyncOptions {
  catalog: CatalogPort;
  engine: Engine;
  /** The name a remote edit's history step carries, given the member ids of
   *  those whose values it brings, newest first. */
  stepLabel(authors: string[]): string;
  /** The name of the undo step teammates' metadata changes make, given their
   *  member ids: it follows "Undid". */
  undoLabel?(authors: string[]): string;
  autoStage(): boolean;
  /** How long catalogue changes gather before they are compared. */
  settleMs?: number;
  now?: () => number;
}

/** A single develop value bigger than this isn't synced. */
export const MAX_VALUE_BYTES = 200 * 1024;

const FLAGS: readonly FlagStatus[] = ["none", "pick", "reject"];
const LABELS: readonly ColorLabel[] = ["none", "red", "yellow", "green", "blue", "purple"];

const isFlag = (v: FieldValue | undefined): v is FlagStatus => typeof v === "string" && FLAGS.some((f) => f === v);
const isLabel = (v: FieldValue | undefined): v is ColorLabel => typeof v === "string" && LABELS.some((l) => l === v);
const isRating = (v: FieldValue | undefined): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 5;
export const isStage = (v: FieldValue | undefined): v is Stage => typeof v === "string" && STAGES.some((s) => s === v);

export const stageRank = (s: FieldValue | undefined): number => (isStage(s) ? STAGES.indexOf(s) : 0);

/** On resuming, photo edits are checked this many at a time, this far
 *  apart, so a big catalogue isn't rewritten all at once. */
const RESUME_EDITS_AT_ONCE = 20;
const RESUME_EDIT_GAP_MS = 100;

/** The label of the step core starts a photo's history with, the photo as
 *  shot. Develop takes a history whose first step has another label as one
 *  missing it, and counts an edit only past it. */
const ORIGINAL = "Original";

/** The fields the catalogue itself holds, which a remote change writes. */
const isCatalogField = (field: string): boolean =>
  field === "rating" || field === "flag" || field === "label" || field.startsWith("kw/");

export function photoKey(photo: Pick<CatalogPhoto, "relPath" | "copyOf" | "copyName">): string {
  const path = photo.relPath.replace(/\\/g, "/").normalize("NFC");
  return photo.copyOf ? `p:${path}#copy:${photo.copyName ?? "copy"}` : `p:${path}`;
}

export function fingerprint(photo: SyncedPhoto): string {
  return [photo.filename, photo.fileSize, photo.exif.dateTimeOriginal ?? "", photo.exif.subSecTimeOriginal ?? ""].join("|");
}

const json = (v: unknown) => JSON.stringify(v ?? null);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Whether two values are the same JSON, whatever order their objects' keys
 *  are in: a history Develop stored again may order them its own way. */
function same(a: unknown, b: unknown): boolean {
  const sorted = (_: string, v: unknown) => (isRecord(v) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))) : v);
  return JSON.stringify(a ?? null, sorted) === JSON.stringify(b ?? null, sorted);
}

/** Whether a value read from a peer's state is a JSON value an op may carry. */
function isFieldValue(v: unknown): v is FieldValue {
  if (v === null || typeof v === "string" || typeof v === "boolean") return true;
  if (typeof v === "number") return Number.isFinite(v);
  if (Array.isArray(v)) return v.every(isFieldValue);
  return typeof v === "object" && v !== undefined && Object.values(v).every(isFieldValue);
}

type EditSnapshot = Pick<EditState["stack"][number], "params" | "paramBag">;
type EditStep = EditState["stack"][number];

interface Newest {
  value: FieldValue | undefined;
  stamp: ChangeStamp | undefined;
}

/** Entities other than photos' own keys that name a photo here by a
 *  fingerprint it alone has: each one's photo, and each photo's entities. */
interface Links {
  photoOf: Map<string, string>;
  entitiesOf: Map<string, string[]>;
}

export class CatalogSync {
  private readonly opts: CatalogSyncOptions;
  private byKey = new Map<string, string>();
  private byFingerprint = new Map<string, string[]>();
  private keyOf = new Map<string, string>();
  private indexedFrom: readonly SyncedPhoto[] | null = null;
  /** Made again when the photos or the room's fingerprints may have changed. */
  private links: Links | null = null;
  private lastSeen = new Map<string, SyncedPhoto>();
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly editTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private unsubscribe: (() => void) | null = null;
  private running = false;
  /** On a side branch: nothing is compared or written until resume(). */
  private paused = false;
  /** A first join that began on a side branch: what the room has no value
   *  for is sent once back on the room's. */
  private seedOnResume = false;
  /** Back on the room's branch, its values being written over the
   *  catalogue's: a stored edit waits until they are, or the switch's own
   *  steps would be taken for the person's. */
  private resuming: Promise<void> | null = null;
  /** What the engine merged while catching up, written once it is done. */
  private startup: Applied[] = [];
  /** The catalogue's changes made while the engine wasn't running, sent once
   *  it has caught up. */
  private offline: { photo: SyncedPhoto; changes: Change[] }[] = [];
  /** Photos with remote values being written to the catalogue: compared again
   *  only once the writes are done, so a value half-written isn't sent back as
   *  a change. */
  private readonly writing = new Map<string, number>();
  /** Photos whose remote edit waits until the person leaves them in Develop. */
  readonly deferred = new Set<string>();
  /** Develop values too big to sync, by photo id. */
  readonly oversized = new Set<string>();
  /** The develop values each photo's catalogue held when last read or
   *  written here. A stored edit sends what changed since, not every value
   *  that differs from the room: with a teammate's edit waiting while the
   *  photo is open, those differences are theirs, not this person's. */
  private readonly editBase = new Map<string, EditStep>();
  private readonly listeners = new Set<() => void>();

  constructor(opts: CatalogSyncOptions) {
    this.opts = opts;
  }

  private get state() {
    return this.opts.engine.state;
  }

  /** Before the engine starts: the changes made here while it wasn't running,
   *  judged against the state kept from last time. They are sent once the
   *  engine has caught up, less those the room then holds too: a catalogue
   *  shared with other computers already holds the changes they made
   *  meanwhile. Nothing on a first join, where the room's values win once they
   *  have arrived. */
  recordOfflineChanges(): void {
    if (this.opts.engine.needsSeed || this.paused) return;
    this.offline = this.opts.catalog
      .photos()
      .map((photo) => ({ photo, changes: this.metadataChanges(photo, false) }))
      .filter((o) => o.changes.length > 0);
  }

  /** Once the engine has caught up: send what changed here while it wasn't
   *  running, write what arrived meanwhile, then, on a first join, send what
   *  the room has no value for. */
  async begin(): Promise<void> {
    await this.opts.engine.idle();
    this.reindex();
    this.running = true;
    const offline = this.offline;
    this.offline = [];
    if (this.paused) {
      this.seedOnResume = this.opts.engine.needsSeed;
      this.unsubscribe = this.opts.catalog.onPhotosChange(() => this.scheduleSettle());
      return;
    }
    // Seen before anything is awaited: a settle meanwhile must not take the
    // catalogue's values, older than what arrived, for changes.
    const photos = this.opts.catalog.photos();
    for (const photo of photos) this.lastSeen.set(photo.id, photo);
    for (const { photo, changes } of offline)
      this.recordPhoto(
        photo,
        changes.filter(([, field, value]) => !this.holds(photo.id, field) || !same(this.value(photo.id, field), value)),
      );
    await this.opts.engine.idle();
    const arrived = this.startup;
    this.startup = [];
    this.applied(arrived);
    if (this.opts.engine.needsSeed) await this.seed(photos);
    this.unsubscribe = this.opts.catalog.onPhotosChange(() => this.scheduleSettle());
  }

  /** Send what the room has no value for: a first join's starting values,
   *  as no one's change, so they move no stage and make no activity line. */
  private async seed(photos: readonly SyncedPhoto[]): Promise<void> {
    for (const photo of photos) this.recordPhoto(photo, this.metadataChanges(photo, true), true);
    for (const photo of photos) await this.storeEdit(photo.id, true);
    this.opts.engine.seeded();
  }

  /** Stop comparing and writing: this member is on a side branch, whose
   *  look stays out of the room and the room's changes out of it. */
  pause(): void {
    // A change made just before is still the person's on the room's branch.
    if (this.settleTimer) {
      clearTimeout(this.settleTimer);
      this.settleTimer = null;
      this.settle();
    }
    this.paused = true;
    for (const t of this.editTimers.values()) clearTimeout(t);
    this.editTimers.clear();
  }

  isPaused(): boolean {
    return this.paused;
  }

  /** Back from a side branch: write the room's values over the catalogue's,
   *  sending nothing of what the catalogue held meanwhile. */
  async resume(): Promise<void> {
    if (!this.paused) return;
    this.paused = false;
    this.startup = [];
    this.editBase.clear();
    this.deferred.clear();
    this.reindex();
    const photos = this.opts.catalog.photos();
    for (const photo of photos) this.lastSeen.set(photo.id, photo);
    if (!this.running) return;
    const restoring = this.restoreRoom(photos);
    this.resuming = restoring;
    try {
      await restoring;
    } finally {
      if (this.resuming === restoring) this.resuming = null;
    }
    this.notify();
  }

  /** The room's values over whatever the switch back wrote: its metadata,
   *  then its develop values on every photo it holds them for, the open one
   *  too (the switch already replaced what it showed), a step only where the
   *  look differs. However the history was moved, no photo is left at an
   *  older look the room has moved on from. */
  private async restoreRoom(photos: readonly SyncedPhoto[]): Promise<void> {
    // Not an undo step: undoing it would push the branch's values back into
    // the room as this person's changes.
    await Promise.all(photos.map((photo) => this.writeRemote(photo)));
    if (this.seedOnResume) {
      this.seedOnResume = false;
      await this.seed(this.opts.catalog.photos());
    }
    const edited = photos.filter((photo) => this.holdsEdit(photo.id));
    for (let i = 0; i < edited.length; i += RESUME_EDITS_AT_ONCE) {
      if (i > 0) await new Promise((r) => setTimeout(r, RESUME_EDIT_GAP_MS));
      if (this.paused || !this.running) return;
      await Promise.all(edited.slice(i, i + RESUME_EDITS_AT_ONCE).map((photo) => this.applyEdit(photo.id)));
    }
  }

  /** Whether the room holds any develop value for the photo. */
  private holdsEdit(photoId: string): boolean {
    return this.entitiesFor(photoId).some((entity) => Object.keys(this.state.fields(entity, "e/")).length > 0);
  }

  private bagDefault(key: string): unknown {
    return this.opts.catalog.bagDefault?.(key);
  }

  private isComputed(key: string): boolean {
    return this.opts.catalog.isComputed?.(key) === true;
  }

  stop(): void {
    this.running = false;
    this.unsubscribe?.();
    if (this.settleTimer) clearTimeout(this.settleTimer);
    for (const t of this.editTimers.values()) clearTimeout(t);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const l of this.listeners) l();
  }

  private reindex(): void {
    const photos = this.opts.catalog.photos();
    if (photos === this.indexedFrom) return;
    this.indexedFrom = photos;
    this.links = null;
    this.byKey = new Map();
    this.byFingerprint = new Map();
    this.keyOf = new Map();
    for (const photo of photos) {
      const key = photoKey(photo);
      this.byKey.set(key, photo.id);
      this.keyOf.set(photo.id, key);
      if (photo.copyOf) continue;
      const fp = fingerprint(photo);
      this.byFingerprint.set(fp, [...(this.byFingerprint.get(fp) ?? []), photo.id]);
    }
  }

  private linked(): Links {
    this.reindex();
    if (this.links) return this.links;
    const links: Links = { photoOf: new Map(), entitiesOf: new Map() };
    for (const [entity, print] of this.state.fingerprints) {
      const matches = this.byKey.has(entity) ? undefined : this.byFingerprint.get(print);
      if (matches?.length !== 1) continue;
      links.photoOf.set(entity, matches[0]);
      links.entitiesOf.set(matches[0], [...(links.entitiesOf.get(matches[0]) ?? []), entity]);
    }
    this.links = links;
    return links;
  }

  /** The local photo an entity names: by path, else by a fingerprint that one
   *  photo alone has. */
  photoIdFor(entity: string): string | undefined {
    this.reindex();
    return this.byKey.get(entity) ?? this.linked().photoOf.get(entity);
  }

  keyFor(photoId: string): string | undefined {
    this.reindex();
    return this.keyOf.get(photoId);
  }

  /** Every entity naming the photo: its own key and those relinked to it. */
  private entitiesFor(photoId: string): string[] {
    const own = this.keyFor(photoId);
    const linked = this.linked().entitiesOf.get(photoId) ?? [];
    return own ? [own, ...linked] : [...linked];
  }

  /** The newest value of each of the photo's fields whose names start with
   *  `prefix`, among the entities naming it, with its stamp. */
  private newest(photoId: string, prefix: string): Map<string, Newest> {
    const out = new Map<string, Newest>();
    for (const entity of this.entitiesFor(photoId))
      for (const [field, value] of Object.entries(this.state.fields(entity, prefix))) {
        const stamp = this.state.stamp(entity, field);
        const held = out.get(field);
        if (!held || newer(stamp, held.stamp)) out.set(field, { value, stamp });
      }
    return out;
  }

  /** The fields the photo's entities hold whose names start with `prefix`,
   *  each the newest of them. */
  photoFields(photoId: string, prefix: string): Record<string, FieldValue> {
    const fields: Record<string, FieldValue> = {};
    for (const [field, { value }] of this.newest(photoId, prefix)) if (value !== undefined) fields[field] = value;
    return fields;
  }

  /** Who wrote each of the photo's fields whose names start with `prefix`,
   *  by the stamps of the values photoFields gives. */
  photoAuthors(photoId: string, prefix: string): Record<string, string> {
    const authors: Record<string, string> = {};
    for (const [field, { stamp }] of this.newest(photoId, prefix)) if (stamp) authors[field] = stamp[1];
    return authors;
  }

  /** Record fields that live in the room alone (an assignee, a note) for each
   *  photo: `changesFor` gives them by the photo's key. */
  recordFor(photoIds: string[], changesFor: (key: string, photoId: string) => Change[]): void {
    const changes: Change[] = [];
    const fp: Record<string, string> = {};
    const byId = new Map(this.opts.catalog.photos().map((p) => [p.id, p]));
    for (const id of photoIds) {
      const photo = byId.get(id);
      if (!photo) continue;
      const key = photoKey(photo);
      changes.push(...changesFor(key, id));
      fp[key] = fingerprint(photo);
    }
    this.opts.engine.record(changes, fp);
  }

  /** The newest value any entity naming the photo holds for `field`. */
  value(photoId: string, field: string): FieldValue | undefined {
    let best: Newest | undefined;
    for (const entity of this.entitiesFor(photoId)) {
      if (!this.state.has(entity, field)) continue;
      const stamp = this.state.stamp(entity, field);
      if (!best || newer(stamp, best.stamp)) best = { value: this.state.value(entity, field), stamp };
    }
    return best?.value;
  }

  /** Whether any entity naming the photo holds `field`. */
  private holds(photoId: string, field: string): boolean {
    return this.entitiesFor(photoId).some((entity) => this.state.has(entity, field));
  }

  /** The member id behind the newest develop value someone else wrote for
   *  the photo. */
  editAuthor(photoId: string): string | undefined {
    const self = this.opts.engine.memberId;
    let last: ChangeStamp | undefined;
    for (const entity of this.entitiesFor(photoId))
      for (const field of Object.keys(this.state.fields(entity, "e/"))) {
        const stamp = this.state.stamp(entity, field);
        if (stamp && stamp[1] !== self && newer(stamp, last)) last = stamp;
      }
    return last?.[1];
  }

  stageOf(photoId: string): Stage {
    const s = this.value(photoId, "stage");
    return isStage(s) ? s : "shot";
  }

  private scheduleSettle(): void {
    if (!this.running || this.settleTimer) return;
    this.settleTimer = setTimeout(() => {
      this.settleTimer = null;
      this.settle();
    }, this.opts.settleMs ?? 250);
  }

  /** Compare the photos that changed since last time with the room. */
  settle(): void {
    if (!this.running || this.paused) return;
    const photos = this.opts.catalog.photos();
    const next = new Map<string, SyncedPhoto>();
    for (const photo of photos) {
      if (this.writing.has(photo.id)) {
        const seen = this.lastSeen.get(photo.id);
        if (seen) next.set(photo.id, seen);
        continue;
      }
      next.set(photo.id, photo);
      if (this.lastSeen.get(photo.id) !== photo) this.recordPhoto(photo, this.metadataChanges(photo, false));
    }
    this.lastSeen = next;
  }

  /** The catalogue's metadata for `photo` where the room differs. `seeding`
   *  gives only what the room has no value for. */
  private metadataChanges(photo: SyncedPhoto, seeding: boolean): Change[] {
    const key = photoKey(photo);
    const changes: Change[] = [];
    const differs = (field: string, value: FieldValue, isDefault: boolean) => {
      const held = this.holds(photo.id, field);
      if (!held && isDefault) return;
      if (held && (seeding || same(this.value(photo.id, field), value))) return;
      changes.push([key, field, value]);
    };
    differs("rating", photo.rating, photo.rating === 0);
    differs("flag", photo.flag, photo.flag === "none");
    differs("label", photo.colorLabel, photo.colorLabel === "none");
    const keywords = new Set(photo.keywords);
    for (const k of keywords) differs(`kw/${k}`, true, false);
    if (!seeding)
      for (const [field, on] of Object.entries(this.photoFields(photo.id, "kw/")))
        if (on === true && !keywords.has(field.slice(3))) changes.push([key, field, false]);
    return changes;
  }

  /** Send `changes` to `photo`'s metadata, moving it on to Culled where they
   *  cull it. `seeding` sends a first join's starting values as no one's. */
  private recordPhoto(photo: SyncedPhoto, changes: Change[], seeding = false): void {
    if (changes.length === 0) return;
    const key = photoKey(photo);
    const culled = changes.some(([, f]) => f === "rating" || f === "flag" || f === "label");
    if (!seeding && culled && this.opts.autoStage() && stageRank(this.value(photo.id, "stage")) < stageRank("culled"))
      changes.push([key, "stage", "culled"]);
    this.opts.engine.record(changes, { [key]: fingerprint(photo) }, { quiet: seeding });
  }

  /** A develop edit was stored for the photo (here or in another window).
   *  While the room's values are being written back, it is judged once they
   *  are. */
  async recordEdit(photoId: string): Promise<void> {
    await this.resuming;
    return this.storeEdit(photoId, false);
  }

  /** `seeding` sends the edit, as no one's change, only when the room holds
   *  no edit for the photo. */
  private async storeEdit(photoId: string, seeding: boolean): Promise<void> {
    if (this.paused) return;
    const photo = this.opts.catalog.photos().find((p) => p.id === photoId);
    if (!photo) return;
    const held = this.editBase.get(photoId);
    const edit = await this.opts.catalog.getEditState(photoId);
    // A remote edit was written meanwhile: judge this one against it.
    if (this.editBase.get(photoId) !== held) return this.storeEdit(photoId, seeding);
    const snap = edit?.stack[edit.currentIndex];
    if (!snap) return;
    // The step last read or written here, stored again (Develop opening the
    // photo): nothing was edited, whatever Develop filled in.
    if (held && snap.timestamp === held.timestamp && snap.label === held.label) return;
    const key = photoKey(photo);
    const room = this.photoFields(photoId, "e/");
    if (seeding && Object.keys(room).length) return;
    const base = this.baseFor(photoId, room, edit);
    this.editBase.set(photoId, snap);
    // Opened in Develop and left untouched: the stored step is the defaults,
    // not an edit, and the room has none to compare it with.
    if (!base && this.opts.catalog.editedAt && this.opts.catalog.editedAt(photoId) === undefined) return;
    const changes: Change[] = [];
    let tooBig = false;
    // Values read or written here since starting are what the room had then,
    // and the room may not yet hold what was sent since. A step before is
    // only what this catalogue held: a value the room already holds is no
    // change, so Develop storing a teammate's edit again sends nothing.
    const sinceKnown = !!base && base === held;
    // `was` is the value before, `roomShows` the room's (undefined where it
    // holds none).
    const compare = (field: string, value: unknown, was: unknown, roomShows: unknown) => {
      if (!isFieldValue(value)) return;
      if (json(value).length > MAX_VALUE_BYTES) {
        tooBig = true;
        return;
      }
      if ((base && same(was, value)) || (!sinceKnown && roomShows !== undefined && same(roomShows, value))) return;
      changes.push([key, field, value]);
    };
    const baseParams = new Map<string, unknown>(base ? Object.entries(base.params) : []);
    for (const [k, v] of Object.entries(snap.params)) compare(`e/p/${k}`, v, baseParams.get(k), room[`e/p/${k}`]);
    const bag = snap.paramBag ?? {};
    const shown = (from: Record<string, unknown> | undefined, k: string) => (from && k in from ? from[k] : this.bagDefault(k));
    const roomShows = (k: string) => {
      const value = room[`e/b/${k}`];
      return value === undefined || value === null ? this.bagDefault(k) : value;
    };
    for (const [k, v] of Object.entries(bag)) if (!this.isComputed(k)) compare(`e/b/${k}`, v, shown(base?.paramBag, k), roomShows(k));
    const gone = base ? Object.keys(base.paramBag ?? {}) : Object.keys(room).filter((f) => f.startsWith("e/b/")).map((f) => f.slice(4));
    for (const k of gone) {
      if (k in bag || this.isComputed(k)) continue;
      const before = sinceKnown ? shown(base?.paramBag, k) : room[`e/b/${k}`];
      if (before !== undefined && before !== null && !same(before, this.bagDefault(k))) changes.push([key, `e/b/${k}`, null]);
    }
    if (tooBig) this.oversized.add(photoId);
    else this.oversized.delete(photoId);
    if (changes.length === 0) return;
    if (!seeding && this.opts.autoStage() && stageRank(this.value(photoId, "stage")) < stageRank("edited"))
      changes.push([key, "stage", "edited"]);
    this.opts.engine.record(changes, { [key]: fingerprint(photo) }, { quiet: seeding });
  }

  /** What the photo's catalogue held before this stored edit: the values last
   *  read or written here, else the step before the current one. None where
   *  the room holds no develop values for the photo (`room`), so the whole
   *  edit goes. */
  private baseFor(photoId: string, room: Record<string, FieldValue>, edit: EditState): EditStep | undefined {
    if (!Object.keys(room).some((field) => field.startsWith("e/p/"))) return undefined;
    return this.editBase.get(photoId) ?? edit.stack[edit.currentIndex - 1];
  }

  /** Mark photos exported (an export processor saw them leave). */
  markExported(photoId: string): void {
    const photo = this.opts.catalog.photos().find((p) => p.id === photoId);
    if (!photo || !this.opts.autoStage()) return;
    const key = photoKey(photo);
    if (this.value(photoId, "stage") !== "exported")
      this.opts.engine.record([[key, "stage", "exported"]], { [key]: fingerprint(photo) });
  }

  setStage(photoIds: string[], stage: Stage): void {
    for (const id of photoIds) {
      const photo = this.opts.catalog.photos().find((p) => p.id === id);
      if (!photo) continue;
      const key = photoKey(photo);
      this.opts.engine.record([[key, "stage", stage]], { [key]: fingerprint(photo) });
    }
  }

  /** The engine merged `applied`: write what changed to the catalogue. A
   *  local op's values came from the catalogue; they are written back only in
   *  case a remote value landed there first, and its edits are already in
   *  place. */
  applied(applied: Applied[], local = false): void {
    if (!this.running) {
      this.startup.push(...applied);
      return;
    }
    this.links = null;
    if (this.paused) {
      this.notify();
      return;
    }
    const photos = new Set<string>();
    const edits = new Set<string>();
    const authors = new Set<string>();
    let room = false;
    for (const a of applied) {
      if (!a.entity.startsWith("p:")) continue;
      const id = this.photoIdFor(a.entity);
      if (!id) continue;
      if (a.field.startsWith("e/")) {
        if (!local) edits.add(id);
      } else if (isCatalogField(a.field)) {
        photos.add(id);
        authors.add(a.by);
      } else room = true;
    }
    const byId = new Map(this.opts.catalog.photos().map((p) => [p.id, p]));
    const written = [...photos].flatMap((id) => byId.get(id) ?? []);
    if (written.length) void this.writeBatch(written, [...authors]);
    for (const id of edits) this.scheduleEdit(id);
    if (photos.size || edits.size || room) this.notify();
  }

  /** Write the room's metadata for `photos` as one undo step. */
  private writeBatch(photos: readonly SyncedPhoto[], authors: string[]): Promise<unknown> {
    const run = () => Promise.all(photos.map((photo) => this.writeRemote(photo)));
    const group = this.opts.catalog.groupUndo;
    const label = this.opts.undoLabel?.(authors) ?? "changes from the team";
    return group ? group.call(this.opts.catalog, label, run) : run();
  }

  private async writeRemote(photo: SyncedPhoto): Promise<void> {
    this.writing.set(photo.id, (this.writing.get(photo.id) ?? 0) + 1);
    try {
      await this.writeValues(photo);
    } finally {
      const left = (this.writing.get(photo.id) ?? 1) - 1;
      if (left > 0) this.writing.set(photo.id, left);
      else this.writing.delete(photo.id);
      this.scheduleSettle();
    }
  }

  private async writeValues(photo: SyncedPhoto): Promise<void> {
    const c = this.opts.catalog;
    const rating = this.value(photo.id, "rating");
    if (isRating(rating) && rating !== photo.rating) await c.setRating(photo.id, rating);
    const flag = this.value(photo.id, "flag");
    if (isFlag(flag) && flag !== photo.flag) await c.setFlag(photo.id, flag);
    const label = this.value(photo.id, "label");
    if (isLabel(label) && label !== photo.colorLabel) await c.setColorLabel(photo.id, label);
    const has = new Set(photo.keywords);
    for (const [field, on] of Object.entries(this.photoFields(photo.id, "kw/"))) {
      const k = field.slice(3);
      if (on === true && !has.has(k)) await c.addKeyword(photo.id, k);
      if (on === false && has.has(k)) await c.removeKeyword(photo.id, k);
    }
  }

  /** Check the photo's edit against the room after the settle time and
   *  `later` ms more. */
  private scheduleEdit(photoId: string, later = 0): void {
    if (this.editTimers.has(photoId) || this.paused) return;
    this.editTimers.set(
      photoId,
      setTimeout(() => {
        this.editTimers.delete(photoId);
        if (this.opts.catalog.editingPhotoId() === photoId) void this.holdEdit(photoId);
        else void this.applyEdit(photoId);
      }, (this.opts.settleMs ?? 250) + later),
    );
  }

  /** Hold the room's edit for the open photo, unless it already matches what
   *  the photo holds: a teammate's undo and redo leave nothing to apply. */
  private async holdEdit(photoId: string): Promise<void> {
    const merged = await this.mergedEdit(photoId);
    if (!merged) return;
    if (merged.unchanged) {
      if (merged.current) this.editBase.set(photoId, merged.current);
      if (!this.deferred.delete(photoId)) return;
    } else this.deferred.add(photoId);
    this.notify();
  }

  /** The photo's look under its cursor (`look`: its current step, else the
   *  as-shot defaults) with the room's develop values laid over it, and which
   *  teammates wrote the values that change it, newest first. An extension
   *  value the bag doesn't hold is its default, so the room's default for it
   *  changes nothing, and a computed value is the photo's own. `unchanged`
   *  where nothing does. */
  private async mergedEdit(photoId: string): Promise<
    | {
        edit: EditState | null;
        current: EditStep | undefined;
        look: EditSnapshot;
        params: DevelopParams;
        paramBag: Record<string, unknown>;
        authors: string[];
        unchanged: boolean;
      }
    | undefined
  > {
    if (this.entitiesFor(photoId).length === 0) return undefined;
    const edit = await this.opts.catalog.getEditState(photoId);
    const current = edit?.stack[edit.currentIndex];
    const look = current ?? (await this.opts.catalog.getLook(photoId));
    const held = new Map<string, unknown>(Object.entries(look.params));
    const bag: Record<string, unknown> = { ...(look.paramBag ?? {}) };
    const showing = (key: string) => (key in bag ? bag[key] : this.bagDefault(key));
    const changedParams: Record<string, FieldValue> = {};
    const stamps: ChangeStamp[] = [];
    for (const [field, { value, stamp }] of this.newest(photoId, "e/")) {
      if (value === undefined) continue;
      const key = field.slice(4);
      if (field.startsWith("e/p/")) {
        if (same(held.get(key), value)) continue;
        changedParams[key] = value;
      } else if (field.startsWith("e/b/")) {
        if (this.isComputed(key)) continue;
        if (value === null ? !(key in bag) : same(showing(key), value)) continue;
        const visible = value !== null || !same(bag[key], this.bagDefault(key));
        if (value === null) delete bag[key];
        else bag[key] = value;
        if (!visible) continue;
      } else continue;
      if (stamp) stamps.push(stamp);
    }
    // A step names the teammates whose values it brings: this member's own,
    // put back after a switch, name no one.
    const self = this.opts.engine.memberId;
    const authors = [...new Set(stamps.sort((a, b) => (newer(a, b) ? -1 : newer(b, a) ? 1 : 0)).map((s) => s[1]))].filter((id) => id !== self);
    const params: DevelopParams = { ...look.params, ...changedParams };
    return { edit, current, look, params, paramBag: bag, authors, unchanged: stamps.length === 0 };
  }

  /** Write the room's develop values for the photo into its edit history, as
   *  one new step after the steps up to its cursor. A photo with no steps
   *  gets core's Original step of its as-shot look first, as its first edit
   *  in Develop would, so it counts as edited. */
  async applyEdit(photoId: string): Promise<void> {
    this.deferred.delete(photoId);
    const merged = await this.mergedEdit(photoId);
    if (!merged) return;
    const { edit, current, look, params, paramBag, authors } = merged;
    if (merged.unchanged) {
      if (current) this.editBase.set(photoId, current);
      this.notify();
      return;
    }
    const now = (this.opts.now ?? Date.now)();
    const step = { timestamp: now, label: this.opts.stepLabel(authors), params, paramBag };
    const kept = edit ? edit.stack.slice(0, edit.currentIndex + 1) : [];
    const first = kept.length ? kept : [{ timestamp: now, label: ORIGINAL, params: look.params, paramBag: look.paramBag ?? {} }];
    const stack = [...first, step];
    this.editBase.set(photoId, step);
    await this.opts.catalog.putEditState({ photoId, stack, currentIndex: stack.length - 1 });
    this.notify();
  }

  /** Apply edits that waited for the person to leave the photo, except the
   *  one still open. */
  flushDeferred(): void {
    const open = this.opts.catalog.editingPhotoId();
    for (const id of [...this.deferred]) if (id !== open) void this.applyEdit(id);
  }
}
