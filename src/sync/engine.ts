// The engine: turns this member's changes into sealed ops, takes everyone's
// ops into the merged state, and keeps presence and the activity feed. It
// seals parcels for one member, and compacts the room's record: a snapshot of
// the state in place of the ops it holds. It knows nothing of the catalogue
// (CatalogSync does) or of the medium (the transport does).

import { openEntry, sealEntry, type Room } from "../crypto/room";
import { t } from "../i18n";
import type { CollabTransport, ReceivedEntry, TransportPhase, TransportSink } from "../transport/types";
import { ChangeClock } from "./clock";
import { ActivityLog, type ActivityEntry } from "./activity";
import type { LocalStore, RoomRecord } from "./local-store";
import { readPayload, type Parcel, type Presence, type Role } from "./payload";
import { RoomState, type Applied, type Change, type FieldValue, type Op, type Register4, type StateSnapshot } from "./state";

const MAX_CHANGES_PER_OP = 400;
/** A snapshot entry's registers, as JSON, stay under this, so the sealed
 *  entry stays under a relay's 256 KiB. */
const MAX_SNAPSHOT_CHARS = 120_000;
const MAX_OUTBOX_BATCH = 200;
const SAVE_DELAY_MS = 2000;
const RETRY_MS = 5000;
const TICK_MS = 5000;
/** How often presence is sent: live, and through a shared folder. */
const PRESENCE_LIVE_MS = 15_000;
const PRESENCE_FOLDER_MS = 30_000;
/** A teammate whose presence hasn't come for two of its heartbeats and this
 *  much more has gone, though it never said so (its app was killed). */
const PRESENCE_GRACE_MS = 10_000;
/** How many ops of this member (a shared folder) or entries of the stream (a
 *  relay) gather before the record is compacted. */
const COMPACT_EVERY = 2000;
/** The first version that reads shared-folder snapshots. */
const READS_SNAPSHOTS = [1, 1, 0];

/** Whether version text `app` ("1.1.0") is at least `least`. */
function atLeast(app: string, least: number[]): boolean {
  const parts = app.split(".").map(Number);
  if (parts.length < 3 || parts.some((n) => !Number.isInteger(n))) return false;
  for (let i = 0; i < least.length; i++) if (parts[i] !== least[i]) return parts[i] > least[i];
  return true;
}

export interface Cursor {
  get(): number;
  set(n: number): void;
}

export interface EngineOptions {
  room: Room;
  memberId: string;
  name(): string;
  /** Made by the engine's caller, given the engine's place in the stream. */
  transport(cursor: Cursor): CollabTransport;
  store: LocalStore;
  now?: () => number;
  /** How long local changes gather before they become one op. */
  flushMs?: number;
  appVersion?: string;
  /** The fields ops changed in the merged state; `local` for this member's
   *  own new ops. */
  onApplied?(applied: Applied[], local: boolean): void;
  /** After the kept record is read and before catching up: the moment to
   *  record changes made while the engine wasn't running. */
  onLoaded?(): void;
  /** A parcel's body for this member, and who sent it. */
  onParcel?(body: FieldValue, from: string): void;
  /** Compact the record once this many ops or entries have gathered since
   *  the last compaction; 0 never compacts by itself. */
  compactEvery?: number;
}

export interface OwnPresence {
  role: Role | "";
  module: string;
  photo: string;
  editing: boolean;
}

export interface MemberView {
  id: string;
  name: string;
  role: Role | "";
  module: string;
  photo: string;
  editing: boolean;
  /** When this member's presence was written, by its clock; null when never seen. */
  seenAt: number | null;
  fresh: boolean;
  /** When an op from this member last arrived here. */
  lastChangeAt: number | null;
  /** How this member's changes reach this computer now: a direct connection,
   *  else the relay or the shared folder. */
  link: MemberLink;
  /** A direct connection is being set up. */
  connecting: boolean;
  /** A direct connection was tried and couldn't be made. */
  directFailed: boolean;
  /** Round trip over the direct connection, in ms. */
  rttMs: number | null;
}

export type MemberLink = "direct" | "relay" | "folder";

/** What teammates changed while this member was away, taken in as it caught
 *  up on starting: who, by member id, and how many photos. */
export interface CaughtUp {
  authors: string[];
  photos: number;
}

export interface HeldView {
  by: string;
  name: string;
  aheadMs: number;
}

export interface EngineView {
  ready: boolean;
  kind: string;
  realtime: boolean;
  phase: TransportPhase;
  detail: string;
  members: MemberView[];
  unsent: number;
  rejected: number;
  held: HeldView[];
  /** Why the room's record couldn't be compacted, in the medium's words. */
  compaction: string;
}

interface HeardPresence {
  presence: Presence;
  receivedAt: number;
}

interface Pending {
  changes: Change[];
  fp: Record<string, string>;
  quiet: boolean;
}

/** Pending changes in runs of one kind, quiet or not, in the order made. */
function runsOf(pending: Pending[]): Pending[][] {
  const runs: Pending[][] = [];
  for (const p of pending) {
    const last = runs.at(-1);
    if (last && last[0].quiet === p.quiet) last.push(p);
    else runs.push([p]);
  }
  return runs;
}

/** One op's changes share a stamp, and of two equal stamps the first taken
 *  stands, so a field changed twice before a flush keeps only its last value. */
function latestOfEach(changes: Change[]): Change[] {
  const byField = new Map<string, Change>();
  for (const change of changes) {
    const at = JSON.stringify([change[0], change[1]]);
    byField.delete(at);
    byField.set(at, change);
  }
  return [...byField.values()];
}

export class Engine {
  state = new RoomState();
  private readonly opts: EngineOptions;
  private readonly now: () => number;
  private clock: ChangeClock;
  private transport: CollabTransport | null = null;
  private cursor = 0;
  private seq = 0;
  private outbox: string[] = [];
  private pending: Pending[] = [];
  private held: Op[] = [];
  private readonly presence = new Map<string, HeardPresence>();
  /** The last presence, sealed ahead so it goes out at once as the window
   *  closes: no sealing can be awaited then. Sealed again every tick, so it
   *  says when the member left to within a few seconds. */
  private farewell: string | null = null;
  private readonly names = new Map<string, string>();
  private readonly lastChange = new Map<string, number>();
  private own: OwnPresence = { role: "", module: "", photo: "", editing: false };
  private phase: TransportPhase = "connecting";
  private detail = "";
  private rejected = 0;
  private work: Promise<void> = Promise.resolve();
  private publishing: Promise<void> | null = null;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private presenceTimer: ReturnType<typeof setTimeout> | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private presenceTimerEvery: ReturnType<typeof setInterval> | null = null;
  private readonly listeners = new Set<() => void>();
  private stopped = false;
  private activityLog = new ActivityLog();
  private compactedSeq = 0;
  private compactedCursor = 0;
  private compacting: Promise<boolean> | null = null;
  /** The medium refused a compaction (a relay from before them): don't try
   *  again by itself this session, and say why. */
  private compactionRefused = false;
  private compactionProblem = "";
  ready = false;
  /** No record of this room was kept here: the member is joining afresh, and
   *  the room's values win over the catalogue's. */
  firstJoin = true;
  /** What the room has no value for is still to be sent from the catalogue:
   *  a first join, or one that began off the room's branch and hasn't been
   *  back on it since. */
  needsSeed = true;
  /** Teammates' changes taken in while catching up on starting. */
  private catchingUp = { authors: new Set<string>(), photos: new Set<string>() };
  private caught: CaughtUp | null = null;

  constructor(opts: EngineOptions) {
    this.opts = opts;
    this.now = opts.now ?? Date.now;
    this.clock = new ChangeClock(opts.memberId, this.now);
  }

  get memberId(): string {
    return this.opts.memberId;
  }

  get realtime(): boolean {
    return this.transport?.realtime ?? false;
  }

  async start(): Promise<void> {
    const record = await this.opts.store.load(this.opts.room.roomId);
    this.firstJoin = !record;
    this.needsSeed = !record || record.unseeded === true;
    if (record) {
      this.state = RoomState.fromJSON(record.state);
      this.cursor = record.cursor;
      this.outbox = [...record.outbox];
      this.seq = record.seq;
      this.activityLog = ActivityLog.fromJSON(record.activity);
      this.compactedSeq = record.compactedSeq ?? 0;
      this.compactedCursor = record.compactedCursor ?? 0;
      for (const [id, name] of Object.entries(record.names ?? {})) if (typeof name === "string") this.names.set(id, name.slice(0, 80));
      // When each teammate last changed something, by the kept feed, until
      // their next change arrives.
      for (const entry of this.activityLog.list())
        if (entry.by !== this.opts.memberId && entry.at > (this.lastChange.get(entry.by) ?? 0)) this.lastChange.set(entry.by, entry.at);
    }
    this.clock = new ChangeClock(this.opts.memberId, this.now, Math.max(record?.clock ?? 0, this.state.latest()?.[0] ?? 0));
    this.opts.onLoaded?.();
    const transport = this.opts.transport({ get: () => this.cursor, set: (n) => this.setCursor(n) });
    this.transport = transport;
    await transport.start(this.sink());
    await this.idle();
    this.seq = Math.max(this.seq, this.state.highest(this.opts.memberId));
    const { authors, photos } = this.catchingUp;
    if (!this.firstJoin && authors.size) this.caught = { authors: [...authors].sort(), photos: photos.size };
    this.ready = true;
    this.tickTimer = setInterval(() => this.tick(), TICK_MS);
    this.presenceTimerEvery = setInterval(() => void this.sendPresence(), this.presenceEvery());
    this.flush();
    void this.publishOutbox();
    void this.sendPresence();
    this.notify();
  }

  async stop(): Promise<void> {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    this.flush();
    this.stopped = true;
    for (const timer of [this.saveTimer, this.presenceTimer]) if (timer) clearTimeout(timer);
    for (const timer of this.timers) clearTimeout(timer);
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.presenceTimerEvery) clearInterval(this.presenceTimerEvery);
    await this.work;
    if (this.ready) await this.sendPresence(true);
    await this.transport?.stop();
    await this.save();
  }

  /** The catalogue's own values the room had none for have been sent. */
  seeded(): void {
    this.needsSeed = false;
    this.scheduleSave();
  }

  /** The window is closing: hand the last presence, sealed ahead, to the
   *  medium at once, so teammates see this member gone from now. */
  leaveNow(): void {
    const transport = this.transport;
    const farewell = this.farewell;
    if (!transport || !farewell || this.stopped) return;
    if (transport.farewell) transport.farewell(farewell);
    else void transport.publishPresence(farewell).catch(() => {});
  }

  private presenceEvery(): number {
    return this.realtime ? PRESENCE_LIVE_MS : PRESENCE_FOLDER_MS;
  }

  /** What teammates changed while this member was away, once it has caught
   *  up on starting; null on a first join or when nothing arrived. */
  caughtUp(): CaughtUp | null {
    return this.caught;
  }

  /** Changes made here, by the catalogue's values. `fp` gives the fingerprint
   *  of each photo they name. `quiet` sends a first join's starting values,
   *  which no one changed now. */
  record(changes: Change[], fp: Record<string, string> = {}, { quiet = false }: { quiet?: boolean } = {}): void {
    if (changes.length === 0) return;
    this.pending.push({ changes, fp, quiet });
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.flush();
    }, this.opts.flushMs ?? 100);
  }

  setPresence(next: OwnPresence): void {
    const same =
      next.role === this.own.role &&
      next.module === this.own.module &&
      next.photo === this.own.photo &&
      next.editing === this.own.editing;
    this.own = next;
    if (same || !this.ready || this.presenceTimer) return;
    this.presenceTimer = setTimeout(() => {
      this.presenceTimer = null;
      void this.sendPresence();
    }, 150);
  }

  /** Resolves once everything that has arrived or been recorded is taken in. */
  async idle(): Promise<void> {
    for (;;) {
      const work = this.work;
      await work;
      if (this.flushTimer) {
        clearTimeout(this.flushTimer);
        this.flushTimer = null;
        this.flush();
      }
      if (this.publishing) await this.publishing;
      if (this.work === work && !this.flushTimer && !this.publishing) return;
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Who changed what, newest first. */
  activity(): readonly ActivityEntry[] {
    return this.activityLog.list();
  }

  /** The name a member last gave, or "Someone". */
  nameOf(memberId: string): string {
    if (memberId === this.opts.memberId) return this.opts.name();
    return this.presence.get(memberId)?.presence.name || this.names.get(memberId) || "Someone";
  }

  /** Seal `bodies` for member `to` alone and send them, each sealed as it
   *  goes out, so a big parcel is never held sealed whole. `tag` names it, for
   *  forgetParcel. */
  async sendParcel(to: string, bodies: Iterable<FieldValue>, tag?: string): Promise<void> {
    const transport = this.transport;
    if (!transport?.sendParcel) throw new Error(t("This room's connection can't carry that to one teammate."));
    const { room, memberId } = this.opts;
    async function* sealed() {
      for (const body of bodies) {
        const parcel: Parcel = { v: 1, kind: "parcel", by: memberId, to, body };
        yield await sealEntry(room, parcel);
      }
    }
    await transport.sendParcel(to, sealed(), tag);
  }

  /** The parcel tagged `tag` has reached `to`: the medium needn't keep it. */
  async forgetParcel(to: string, tag: string): Promise<void> {
    await this.transport?.forgetParcel?.(to, tag);
  }

  /** Put a snapshot of the state in the record in place of what it holds.
   *  False where the transport can't or refused, or while an op waits on a
   *  clock running ahead (a snapshot would leave it out). */
  compact(): Promise<boolean> {
    this.compacting ??= this.compactNow().finally(() => (this.compacting = null));
    return this.compacting;
  }

  private async compactNow(): Promise<boolean> {
    const transport = this.transport;
    if (!transport?.compact || !this.ready || this.stopped) return false;
    await this.idle();
    if (this.held.length) return false;
    const through = this.cursor;
    const me = this.opts.memberId;
    const own = transport.compaction === "own";
    if (own && !this.everyoneHasOwnLog()) return false;
    const regs = own ? this.state.registers().filter((r) => r[3][1] === me) : this.state.registers();
    const seen = own ? { [me]: this.seq } : { ...this.state.seenUpTo(), [me]: this.seq };
    const entries = await this.snapshotEntries(regs, seen);
    try {
      await transport.compact(entries, through);
    } catch (e) {
      this.compactionRefused = true;
      this.compactionProblem = e instanceof Error ? e.message : String(e);
      this.notify();
      return false;
    }
    this.compactionProblem = "";
    this.compactedSeq = this.seq;
    this.compactedCursor = Math.max(this.cursor, through);
    this.scheduleSave();
    return true;
  }

  /** The registers as sealed `state` entries; the last carries the op counts,
   *  so a reader marks the ops seen only once it has every register. */
  private async snapshotEntries(regs: Register4[], seen: Record<string, number>): Promise<string[]> {
    const fp = Object.fromEntries(this.state.fingerprints);
    const chunks: Register4[][] = [[]];
    let chars = 0;
    for (const reg of regs) {
      const size = JSON.stringify(reg).length;
      const last = chunks[chunks.length - 1];
      if (last.length && (last.length >= MAX_CHANGES_PER_OP || chars + size > MAX_SNAPSHOT_CHARS)) {
        chunks.push([reg]);
        chars = size;
      } else {
        last.push(reg);
        chars += size;
      }
    }
    const out: string[] = [];
    for (const [i, chunk] of chunks.entries()) {
      const named = new Set(chunk.map((r) => r[0]));
      const snapshot: StateSnapshot = {
        v: 1,
        kind: "state",
        by: this.opts.memberId,
        regs: chunk,
        fp: Object.fromEntries(Object.entries(fp).filter(([entity]) => named.has(entity))),
        ...(i === chunks.length - 1 ? { seen } : {}),
      };
      out.push(await sealEntry(this.opts.room, snapshot));
    }
    return out;
  }

  /** Whether every other member known here reads snapshots (1.1 or later)
   *  and has taken every op of this member's: only then may a shared folder
   *  lose this member's older log. A member never heard from counts as not. */
  private everyoneHasOwnLog(): boolean {
    const me = this.opts.memberId;
    const ids = new Set([...this.presence.keys(), ...this.names.keys(), ...Object.keys(this.state.seenUpTo())]);
    ids.delete(me);
    for (const id of ids) {
      const heard = this.presence.get(id)?.presence;
      if (!heard || !atLeast(heard.app, READS_SNAPSHOTS) || (heard.seen?.[me] ?? 0) < this.seq) return false;
    }
    return true;
  }

  /** Whether enough has gathered since the last compaction to make one worth
   *  its snapshot. */
  private compactionDue(): boolean {
    const every = this.opts.compactEvery ?? COMPACT_EVERY;
    const transport = this.transport;
    if (every <= 0 || this.compactionRefused || !transport?.compact || !this.ready || this.compacting) return false;
    const own = transport.compaction === "own";
    const gathered = own ? this.seq - this.compactedSeq : this.cursor - this.compactedCursor;
    if (gathered < every) return false;
    const regs = own ? this.state.registers().filter((r) => r[3][1] === this.opts.memberId).length : this.state.registers().length;
    return gathered >= 2 * Math.ceil(regs / MAX_CHANGES_PER_OP);
  }

  view(): EngineView {
    const now = this.now();
    const freshMs = this.realtime ? 90_000 : 240_000;
    const links = this.transport?.links?.() ?? {};
    const fallback: MemberLink = this.transport?.kind === "relay" ? "relay" : "folder";
    const ids = new Set([...this.presence.keys(), ...this.names.keys(), ...Object.keys(links)]);
    ids.delete(this.opts.memberId);
    const members: MemberView[] = [...ids].map((id) => {
      const got = this.presence.get(id);
      const heard = got?.presence;
      return {
        id,
        name: heard?.name || this.names.get(id) || "Someone",
        role: heard?.role ?? "",
        module: heard?.module ?? "",
        photo: heard?.photo ?? "",
        editing: heard?.editing ?? false,
        seenAt: heard?.wall ?? null,
        fresh:
          !!got &&
          !got.presence.left &&
          Math.abs(now - got.presence.wall) <= freshMs &&
          now - got.receivedAt <= 2 * (got.presence.every ?? PRESENCE_FOLDER_MS) + PRESENCE_GRACE_MS,
        lastChangeAt: this.lastChange.get(id) ?? null,
        link: links[id]?.state === "open" ? "direct" : fallback,
        connecting: links[id]?.state === "connecting",
        directFailed: links[id]?.state === "failed",
        rttMs: links[id]?.state === "open" ? links[id].rttMs : null,
      };
    });
    members.sort((a, b) => Number(b.fresh) - Number(a.fresh) || a.name.localeCompare(b.name));
    const ahead = new Map<string, number>();
    for (const op of this.held) ahead.set(op.by, Math.max(ahead.get(op.by) ?? 0, op.at[0] - now));
    return {
      ready: this.ready,
      kind: this.transport?.kind ?? "",
      realtime: this.realtime,
      phase: this.phase,
      detail: this.detail,
      members,
      unsent: this.outbox.length + this.pending.length,
      rejected: this.rejected,
      held: [...ahead].map(([by, aheadMs]) => ({ by, name: this.names.get(by) || "Someone", aheadMs })),
      compaction: this.compactionProblem,
    };
  }

  /** Release ops that were too far ahead once this clock has caught up, and
   *  compact the record when it is due. */
  tick(): void {
    if (this.ready && !this.stopped) void this.sealFarewell();
    if (this.compactionDue()) void this.compact();
    if (this.held.length === 0) return;
    this.enqueue(async () => {
      const due = this.held.filter((op) => !this.clock.tooFarAhead(op.at));
      if (due.length === 0) return;
      this.held = this.held.filter((op) => !due.includes(op));
      const applied: Applied[] = [];
      const heard: Applied[] = [];
      for (const op of due) {
        const changed = this.applyOp(op);
        applied.push(...changed);
        if (!op.quiet) heard.push(...changed);
      }
      this.afterApplied(applied, false, heard);
    });
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  private enqueue(task: () => Promise<void>): void {
    this.work = this.work.then(task).catch((e: unknown) => {
      this.detail = e instanceof Error ? e.message : String(e);
    });
  }

  private setCursor(n: number): void {
    this.cursor = n;
    this.scheduleSave();
  }

  private sink(): TransportSink {
    return {
      entries: (batch) => this.enqueue(() => this.take(batch)),
      presence: (data, origin) => this.enqueue(() => this.takePresence(data, origin)),
      status: (s) => {
        this.phase = s.phase;
        this.detail = s.detail ?? "";
        if (s.phase === "live" && this.ready) void this.publishOutbox();
        this.notify();
      },
      reset: () => this.enqueue(() => this.republish()),
      linksChanged: () => this.notify(),
      parcel: (batch) => this.enqueue(() => this.takeParcels(batch)),
    };
  }

  private async takeParcels(batch: ReceivedEntry[]): Promise<void> {
    for (const entry of batch) {
      const payload = readPayload(await openEntry(this.opts.room, entry.data));
      if (!payload || payload.kind !== "parcel" || (entry.origin !== undefined && payload.by !== entry.origin)) {
        this.rejected++;
        continue;
      }
      if (payload.to !== this.opts.memberId) continue;
      this.opts.onParcel?.(payload.body, payload.by);
    }
    this.notify();
  }

  private applyOp(op: Op): Applied[] {
    this.clock.observe(op.at);
    if (op.name) this.names.set(op.by, op.name);
    const applied = this.state.apply(op);
    this.activityLog.add(op);
    if (op.by !== this.opts.memberId && !op.quiet) this.lastChange.set(op.by, this.now());
    return applied;
  }

  /** `heard` is what of `applied` teammates changed now, which catching up
   *  counts: not a first join's starting values. */
  private afterApplied(applied: Applied[], local = false, heard: Applied[] = applied): void {
    if (!this.ready && !local)
      for (const a of heard) {
        if (a.by === this.opts.memberId) continue;
        this.catchingUp.authors.add(a.by);
        if (a.entity.startsWith("p:")) this.catchingUp.photos.add(a.entity);
      }
    if (applied.length) this.opts.onApplied?.(applied, local);
    this.scheduleSave();
    this.notify();
  }

  private async take(batch: ReceivedEntry[]): Promise<void> {
    const applied: Applied[] = [];
    const heard: Applied[] = [];
    for (const entry of batch) {
      const payload = readPayload(await openEntry(this.opts.room, entry.data));
      if (!payload || (entry.origin !== undefined && payload.by !== entry.origin)) {
        this.rejected++;
        continue;
      }
      if (payload.kind === "ops") {
        if (this.state.hasSeen(payload.by, payload.seq)) continue;
        if (this.clock.tooFarAhead(payload.at)) {
          if (!this.held.some((h) => h.by === payload.by && h.seq === payload.seq)) this.held.push(payload);
          if (payload.name) this.names.set(payload.by, payload.name);
          continue;
        }
        const changed = this.applyOp(payload);
        applied.push(...changed);
        if (!payload.quiet) heard.push(...changed);
      } else if (payload.kind === "state") {
        for (const reg of payload.regs) this.clock.observe(reg[3]);
        const changed = this.state.applySnapshot(payload);
        applied.push(...changed);
        heard.push(...changed);
        // Another member compacted the record: the count starts again here.
        if (payload.seen && Object.keys(payload.seen).length) this.compactedCursor = Math.max(this.compactedCursor, this.cursor);
      } else if (payload.kind === "parcel") {
        this.rejected++;
      } else if (payload.by !== this.opts.memberId) {
        this.presence.set(payload.by, { presence: payload, receivedAt: this.now() });
        if (payload.name) this.names.set(payload.by, payload.name);
      }
    }
    this.afterApplied(applied, false, heard);
  }

  private async takePresence(data: string, origin?: string): Promise<void> {
    const payload = readPayload(await openEntry(this.opts.room, data));
    if (!payload || payload.kind !== "presence" || (origin !== undefined && payload.by !== origin)) {
      this.rejected++;
      this.notify();
      return;
    }
    if (payload.by === this.opts.memberId) return;
    this.presence.set(payload.by, { presence: payload, receivedAt: this.now() });
    if (payload.name) this.names.set(payload.by, payload.name);
    this.notify();
  }

  private flush(): void {
    if (!this.ready || this.stopped || this.pending.length === 0) return;
    const pending = this.pending;
    this.pending = [];
    this.enqueue(async () => {
      const applied: Applied[] = [];
      for (const run of runsOf(pending)) applied.push(...(await this.sealRun(run)));
      this.afterApplied(applied, true);
      void this.publishOutbox();
    });
  }

  /** One run of pending changes, quiet or not, as ops in the outbox. */
  private async sealRun(pending: Pending[]): Promise<Applied[]> {
    const changes = latestOfEach(pending.flatMap((p) => p.changes));
    const fp: Record<string, string> = Object.assign({}, ...pending.map((p) => p.fp));
    const quiet = pending[0]?.quiet ?? false;
    const applied: Applied[] = [];
    for (let i = 0; i < changes.length; i += MAX_CHANGES_PER_OP) {
      const ch = changes.slice(i, i + MAX_CHANGES_PER_OP);
      const named = new Set(ch.map((c) => c[0]));
      const op: Op = {
        v: 1,
        kind: "ops",
        by: this.opts.memberId,
        name: this.opts.name(),
        seq: ++this.seq,
        at: this.clock.next(),
        ch,
        fp: Object.fromEntries(Object.entries(fp).filter(([entity]) => named.has(entity))),
        ...(quiet ? { quiet: true } : {}),
      };
      applied.push(...this.state.apply(op));
      this.activityLog.add(op);
      this.outbox.push(await sealEntry(this.opts.room, op));
    }
    return applied;
  }

  private async republish(): Promise<void> {
    if (this.state.registers().length === 0) return;
    this.outbox.push(...(await this.snapshotEntries(this.state.registers(), this.state.seenUpTo())));
    this.scheduleSave();
    if (this.ready) void this.publishOutbox();
  }

  private publishOutbox(): Promise<void> {
    if (this.publishing) return this.publishing;
    const transport = this.transport;
    if (!transport || this.outbox.length === 0 || this.stopped) return Promise.resolve();
    this.publishing = (async () => {
      try {
        while (this.outbox.length && !this.stopped) {
          const batch = this.outbox.slice(0, MAX_OUTBOX_BATCH);
          await transport.publish(batch);
          this.outbox.splice(0, batch.length);
          this.scheduleSave();
        }
      } catch (e) {
        this.detail = e instanceof Error ? e.message : String(e);
        this.later(() => void this.publishOutbox(), RETRY_MS);
      } finally {
        this.publishing = null;
        this.notify();
      }
    })();
    return this.publishing;
  }

  /** Send this member's presence now, rather than at the next heartbeat. */
  announce(): Promise<void> {
    return this.sendPresence();
  }

  private presenceNow(left: boolean): Presence {
    return {
      v: 1,
      kind: "presence",
      by: this.opts.memberId,
      name: this.opts.name(),
      role: this.own.role,
      module: this.own.module,
      photo: this.own.photo,
      editing: this.own.editing,
      wall: this.now(),
      app: this.opts.appVersion ?? "",
      seen: this.state.seenUpTo(),
      every: this.presenceEvery(),
      ...(left ? { left: true } : {}),
    };
  }

  private async sealFarewell(): Promise<void> {
    this.farewell = await sealEntry(this.opts.room, this.presenceNow(true));
  }

  /** `left`: the last one, as this member leaves the room or quits. */
  private async sendPresence(left = false): Promise<void> {
    if (!this.transport || (this.stopped && !left)) return;
    try {
      await this.transport.publishPresence(await sealEntry(this.opts.room, this.presenceNow(left)));
      if (!left) await this.sealFarewell();
    } catch {
      /* the next heartbeat tries again */
    }
  }

  private later(task: () => void, ms: number): void {
    if (this.stopped) return;
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      task();
    }, ms);
    this.timers.add(timer);
  }

  private scheduleSave(): void {
    if (this.saveTimer || this.stopped) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.save();
    }, SAVE_DELAY_MS);
  }

  /** Keep the room's record now. */
  async save(): Promise<void> {
    const record: RoomRecord = {
      state: this.state.toJSON(),
      cursor: this.cursor,
      outbox: this.outbox,
      seq: this.seq,
      clock: this.clock.lastAt,
      activity: this.activityLog.toJSON(),
      compactedSeq: this.compactedSeq,
      compactedCursor: this.compactedCursor,
      names: Object.fromEntries(this.names),
      ...(this.needsSeed ? { unseeded: true } : {}),
    };
    await this.opts.store.save(this.opts.room.roomId, record);
  }
}
