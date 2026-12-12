// The shared-folder transport: a folder a sync tool (Google Drive, OneDrive,
// Dropbox, Syncthing, a NAS share) keeps the same on every computer.
//
//   <root>/.studio-collab/<roomId>/members/<memberId>/ops-000001.log
//                                                      presence.log
//                                                      snap-000001.log
//                                                      parcels/<to>-<time>-<n>.log
//
// The room's folder is hidden, so a room kept in the shoot folder is never
// listed as photos. 1.0.x made rooms in "studio-collab": a member joins such a
// room there, so teammates on 1.0.x see it, and every member reads both, so it
// sees a 1.0.x teammate wherever the room is. A member keeps writing where its
// own folder already is.
//
// Each member writes only its own folder, so two computers never write one
// file and the sync tool never has to pick a winner. A log only ever grows, a
// line at a time; past a size it is closed and the next one starts with a
// header line ("h1 <n>") saying how many lines the closed one holds, so readers
// know when they have all of it and stop reading it. Readers take only lines
// that end in "\n" (a file still downloading is cut off anywhere), read
// conflicted copies like the original (their lines are mostly duplicates,
// which the engine skips), and skip the sync tools' temp files.
//
// Compaction writes a snapshot (the registers this member wrote last) and then
// removes the member's older logs, which the snapshot stands in for; readers
// read only a member's newest snapshot. A parcel for one member is a file in
// the sender's parcels folder named for its recipient, written as it is made
// and ended with an end line; readers read it only while it grows, and the
// sender removes it once it has arrived, or after an hour.

import { t } from "../i18n";
import type { FolderLike } from "./folder-like";
import type { CollabTransport, ParcelEntries, ReceivedEntry, TransportSink } from "./types";

export interface FolderTransportOptions {
  root: FolderLike;
  roomId: string;
  memberId: string;
  /** Between polls; 0 polls only when asked (tests). */
  pollMs?: number;
  maxSegmentLines?: number;
  maxSegmentBytes?: number;
  now?: () => number;
}

const MEMBER = /^[0-9a-f]{16}$/;
const LOG = /^ops-(\d{6})(.*)\.log$/;
const HEADER = /^h1 (\d+)$/;
const SNAPSHOT = /^snap-(\d{6})(.*)\.log$/;
/** The last line of a whole snapshot or parcel file. */
const FILE_END = "h1 end";
const PARCELS = "parcels";
const PARCEL = /^([0-9a-f]{16})-(\d+)-([0-9a-f]{8,32})\.log$/;
const PARCELS_KEPT_MS = 60 * 60_000;
/** How often this member's old parcels are cleared away while polling. */
const PARCEL_SWEEP_MS = 60_000;
/** Where rooms are kept: the hidden folder, then the one 1.0.x made. */
const ROOM_FOLDERS = [".studio-collab", "studio-collab"] as const;
/** How often a place rooms are kept that the room isn't in yet is looked at
 *  again, for a teammate on another version: the shoot folder may hold
 *  thousands of photos to list. */
const ROOM_FOLDERS_LOOKED_AT_MS = 30_000;
const PRESENCE_FILE = "presence.log";
const SIGNAL_FILE = "signal.log";
/** Signals kept in a member's signal file: the latest of each kind is enough. */
const SIGNALS_KEPT = 8;

const segmentName = (n: number) => `ops-${String(n).padStart(6, "0")}.log`;
const snapshotName = (n: number) => `snap-${String(n).padStart(6, "0")}.log`;
const isTemp = (name: string) => /^[.~]/.test(name) || /\.tmp$/i.test(name);

/** Whether `name` is a log, or a sync tool's copy of one, and not a temp file. */
function logSegment(name: string): number | null {
  const m = isTemp(name) ? null : LOG.exec(name);
  return m ? Number(m[1]) : null;
}

/** The generation of a snapshot, or of a sync tool's copy of one. */
function snapshotOf(name: string): number | null {
  const m = isTemp(name) ? null : SNAPSHOT.exec(name);
  return m ? Number(m[1]) : null;
}

/** The "\n"-terminated lines of `text` and the length they take up. */
function completeLines(text: string): { lines: string[]; length: number } {
  const end = text.lastIndexOf("\n");
  if (end === -1) return { lines: [], length: 0 };
  return { lines: text.slice(0, end).split("\n").map((l) => l.replace(/\r$/, "")), length: end + 1 };
}

interface FileProgress {
  lines: number;
  length: number;
  done: boolean;
}

interface MemberProgress {
  files: Map<string, FileProgress>;
  /** Segment number → how many lines it holds, from the next one's header. */
  closedAt: Map<number, number>;
  presence: string | null;
  signals: Set<string>;
  /** Lines taken from each parcel file left for this member, and its size
   *  then: a file read to its end line, or the same size as last time, isn't
   *  read again. */
  parcels: Map<string, { lines: number; size: number; done: boolean }>;
}

export class FolderTransport implements CollabTransport {
  readonly kind = "folder";
  readonly realtime = false;
  readonly compaction = "own";
  private readonly opts: Required<FolderTransportOptions>;
  private sink: TransportSink | null = null;
  private members: { top: string; folder: FolderLike }[] | null = null;
  private membersLookedAt = -Infinity;
  private own: FolderLike | null = null;
  /** The last presence, once the window began to close: what a presence
   *  write still queued writes instead. */
  private lastWords: string | null = null;
  private readonly progress = new Map<string, MemberProgress>();
  private segment = 1;
  private segmentText = "";
  private segmentLines = 0;
  private segmentEntries = 0;
  private snapshot = 0;
  private sweptAt = -Infinity;
  private writes: Promise<void> = Promise.resolve();
  private signals: string[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private polling: Promise<void> | null = null;
  private stopped = false;

  constructor(opts: FolderTransportOptions) {
    this.opts = {
      ...opts,
      pollMs: opts.pollMs ?? 1500,
      maxSegmentLines: opts.maxSegmentLines ?? 1000,
      maxSegmentBytes: opts.maxSegmentBytes ?? 256 * 1024,
      now: opts.now ?? Date.now,
    };
  }

  async start(sink: TransportSink): Promise<void> {
    this.sink = sink;
    this.stopped = false;
    sink.status({ phase: "connecting" });
    try {
      await this.openOwn();
    } catch (e) {
      sink.status({ phase: "problem", detail: e instanceof Error ? e.message : String(e) });
    }
    await this.poll();
    this.schedule();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.writes;
  }

  publish(entries: string[]): Promise<void> {
    const write = this.writes.then(() => this.append(entries));
    this.writes = write.catch(() => {});
    return write;
  }

  publishPresence(entry: string): Promise<void> {
    const write = this.writes.then(async () => {
      const own = await this.ownFolder();
      await own.writeText(PRESENCE_FILE, `${this.lastWords ?? entry}\n`);
    });
    this.writes = write.catch(() => {});
    return write;
  }

  farewell(entry: string): void {
    this.lastWords = entry;
    void this.own?.writeText(PRESENCE_FILE, `${entry}\n`).catch(() => {});
  }

  publishSignal(blob: string): Promise<void> {
    this.signals = [...this.signals, blob].slice(-SIGNALS_KEPT);
    const text = `${this.signals.join("\n")}\n`;
    const write = this.writes.then(async () => (await this.ownFolder()).writeText(SIGNAL_FILE, text));
    this.writes = write.catch(() => {});
    return write;
  }

  /** Leave `entries` for member `to` in this member's parcels folder, and
   *  clear away parcels left more than an hour ago. */
  sendParcel(to: string, entries: ParcelEntries, tag?: string): Promise<void> {
    const write = this.writes.then(async () => {
      const parcels = await this.parcelsFolder();
      const name = tag && /^[0-9a-f]{8,32}$/.test(tag) ? tag : [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join("");
      async function* withEnd() {
        for await (const entry of entries) yield entry;
        yield FILE_END;
      }
      await parcels.writeLines(`${to}-${this.opts.now()}-${name}.log`, withEnd());
    });
    this.writes = write.catch(() => {});
    return write;
  }

  forgetParcel(to: string, tag: string): Promise<void> {
    const write = this.writes.then(async () => {
      const parcels = await this.parcelsFolder();
      for (const file of await parcels.list()) {
        const m = PARCEL.exec(file.name);
        if (file.kind === "file" && m?.[1] === to && m[3] === tag) await parcels.remove(file.name);
      }
    });
    this.writes = write.catch(() => {});
    return write;
  }

  private async parcelsFolder(): Promise<FolderLike> {
    const parcels = await (await this.ownFolder()).folder(PARCELS, true);
    if (!parcels) throw new Error(t("Couldn't make this computer's parcels folder in the room"));
    return parcels;
  }

  /** Remove this member's parcels left more than an hour ago, at most once a
   *  minute: every member's sync tool downloads them meanwhile. */
  private async sweepParcels(): Promise<void> {
    const now = this.opts.now();
    if (now - this.sweptAt < PARCEL_SWEEP_MS) return;
    this.sweptAt = now;
    const own = await this.ownFolder();
    if (!(await own.list()).some((e) => e.name === PARCELS && e.kind === "directory")) return;
    const parcels = await this.parcelsFolder();
    for (const file of await parcels.list()) {
      const sent = PARCEL.exec(file.name)?.[2];
      if (file.kind === "file" && sent && now - Number(sent) > PARCELS_KEPT_MS) await parcels.remove(file.name);
    }
  }

  /** Write the snapshot, close the log it stands in for, and remove that log
   *  and any older snapshot. */
  compact(entries: string[]): Promise<void> {
    const write = this.writes.then(async () => {
      const own = await this.ownFolder();
      const generation = this.snapshot + 1;
      await own.writeText(snapshotName(generation), `${entries.map((e) => `${e}\n`).join("")}${FILE_END}\n`);
      this.snapshot = generation;
      if (this.segmentEntries > 0) {
        const closed = this.segmentLines;
        this.segment++;
        this.segmentText = `h1 ${closed}\n`;
        this.segmentLines = 1;
        this.segmentEntries = 0;
        await own.writeText(segmentName(this.segment), this.segmentText);
      }
      for (const file of await own.list()) {
        if (file.kind !== "file") continue;
        const segment = logSegment(file.name);
        const snapshot = snapshotOf(file.name);
        if ((segment !== null && segment < this.segment) || (snapshot !== null && snapshot < generation)) await own.remove(file.name);
      }
    });
    this.writes = write.catch(() => {});
    return write;
  }

  /** Read whatever is new in every member's folder. */
  poll(): Promise<void> {
    if (!this.polling) this.polling = this.readAll().finally(() => (this.polling = null));
    return this.polling;
  }

  private schedule(): void {
    if (this.stopped || this.opts.pollMs <= 0) return;
    this.timer = setTimeout(() => {
      void this.poll().finally(() => this.schedule());
    }, this.opts.pollMs);
  }

  /** The room's members folder under `top`, made with `create`; null when it
   *  isn't there and `create` is false. */
  private async membersUnder(top: string, create: boolean): Promise<FolderLike | null> {
    const kept = await this.opts.root.folder(top, create);
    const room = await kept?.folder(this.opts.roomId, create);
    return (await room?.folder("members", create)) ?? null;
  }

  /** Where this member writes: where its own folder already is, else where a
   *  1.0.x member made the room, else the hidden folder. */
  private async ownTop(): Promise<string> {
    const [hidden, older] = ROOM_FOLDERS;
    let olderRoom = false;
    for (const top of ROOM_FOLDERS) {
      const members = await this.membersUnder(top, false);
      if (!members) continue;
      if (await members.folder(this.opts.memberId, false)) return top;
      if (top === older) olderRoom = true;
    }
    return olderRoom ? older : hidden;
  }

  /** Every folder of the room's members there is, this member's own made. */
  private async membersFolders(): Promise<{ top: string; folder: FolderLike }[]> {
    const now = this.opts.now();
    const whole = this.members?.length === ROOM_FOLDERS.length;
    if (this.members && (whole || now - this.membersLookedAt < ROOM_FOLDERS_LOOKED_AT_MS)) return this.members;
    this.membersLookedAt = now;
    await this.ownFolder();
    const found: { top: string; folder: FolderLike }[] = [];
    for (const top of ROOM_FOLDERS) {
      const folder = await this.membersUnder(top, false);
      if (folder) found.push({ top, folder });
    }
    this.members = found;
    return found;
  }

  private async ownFolder(): Promise<FolderLike> {
    if (this.own) return this.own;
    const members = await this.membersUnder(await this.ownTop(), true);
    if (!members) throw new Error(t("Couldn't make the room's folder"));
    const own = await members.folder(this.opts.memberId, true);
    if (!own) throw new Error(t("Couldn't make this computer's folder in the room"));
    this.own = own;
    return own;
  }

  /** Find where this member's own log ends, to carry on from there. */
  private async openOwn(): Promise<void> {
    const own = await this.ownFolder();
    const files = (await own.list()).filter((e) => e.kind === "file");
    const segments = files
      .map((e) => (LOG.exec(e.name)?.[2] === "" ? logSegment(e.name) : null))
      .filter((n): n is number => n !== null);
    const snapshots = files.map((e) => (SNAPSHOT.exec(e.name)?.[2] === "" ? snapshotOf(e.name) : null)).filter((n): n is number => n !== null);
    this.snapshot = Math.max(0, ...snapshots);
    this.segment = segments.length ? Math.max(...segments) : 1;
    const { lines } = completeLines((await own.readText(segmentName(this.segment))) ?? "");
    this.segmentText = lines.length ? `${lines.join("\n")}\n` : "";
    this.segmentLines = lines.length;
    this.segmentEntries = lines.filter((l) => !HEADER.test(l)).length;
  }

  private async append(entries: string[]): Promise<void> {
    if (entries.length === 0) return;
    const own = await this.ownFolder();
    for (const entry of entries) {
      const full =
        this.segmentEntries >= this.opts.maxSegmentLines ||
        (this.segmentEntries > 0 && this.segmentText.length + entry.length + 1 > this.opts.maxSegmentBytes);
      if (full) {
        await own.writeText(segmentName(this.segment), this.segmentText);
        const closed = this.segmentLines;
        this.segment++;
        this.segmentText = `h1 ${closed}\n`;
        this.segmentLines = 1;
        this.segmentEntries = 0;
      }
      this.segmentText += `${entry}\n`;
      this.segmentLines++;
      this.segmentEntries++;
    }
    await own.writeText(segmentName(this.segment), this.segmentText);
  }

  private async readAll(): Promise<void> {
    const sink = this.sink;
    if (!sink) return;
    try {
      await this.sweepParcels();
      for (const { top, folder: members } of await this.membersFolders()) {
        for (const entry of await members.list()) {
          if (entry.kind !== "directory" || !MEMBER.test(entry.name)) continue;
          const folder = await members.folder(entry.name, false);
          if (folder) await this.readMember(entry.name, folder, sink, `${top}/${entry.name}`);
        }
      }
      if (!this.stopped) sink.status({ phase: "live" });
    } catch (e) {
      this.members = null;
      this.own = null;
      sink.status({ phase: "problem", detail: e instanceof Error ? e.message : String(e) });
    }
  }

  /** Read what is new in `member`'s folder; `key` names the folder, as a member
   *  may have one in each place rooms are kept. */
  private async readMember(member: string, folder: FolderLike, sink: TransportSink, key: string): Promise<void> {
    const progress = this.progress.get(key) ?? {
      files: new Map(),
      closedAt: new Map(),
      presence: null,
      signals: new Set(),
      parcels: new Map(),
    };
    this.progress.set(key, progress);
    const listed = await folder.list();

    const presence = completeLines((await folder.readText(PRESENCE_FILE)) ?? "").lines.at(-1) ?? null;
    if (presence && presence !== progress.presence) {
      progress.presence = presence;
      sink.presence(presence, member);
    }

    if (sink.signal && member !== this.opts.memberId) {
      const lines = completeLines((await folder.readText(SIGNAL_FILE)) ?? "").lines.filter(Boolean);
      for (const line of lines) if (!progress.signals.has(line)) sink.signal(line, member);
      progress.signals = new Set(lines);
    }

    if (sink.parcel && member !== this.opts.memberId && listed.some((e) => e.name === PARCELS && e.kind === "directory"))
      await this.readParcels(member, folder, progress, sink);

    const files = listed.filter((e) => e.kind === "file");
    const snapshots = files.map((e) => ({ name: e.name, generation: snapshotOf(e.name) }));
    const newest = Math.max(0, ...snapshots.map((s) => s.generation ?? 0));
    for (const snapshot of snapshots) {
      if (snapshot.generation !== newest) continue;
      const file = progress.files.get(snapshot.name) ?? { lines: 0, length: 0, done: false };
      progress.files.set(snapshot.name, file);
      if (file.done) continue;
      const text = await folder.readText(snapshot.name);
      if (text === null) continue;
      const { lines, length } = completeLines(text);
      const fresh = lines.slice(file.lines).filter((l) => l && !l.startsWith("h1 ")).map((data) => ({ data, origin: member }));
      file.done = lines.includes(FILE_END);
      file.lines = lines.length;
      file.length = length;
      if (fresh.length) sink.entries(fresh);
    }

    const logs = files
      .map((e) => ({ name: e.name, segment: logSegment(e.name) }))
      .filter((e): e is { name: string; segment: number } => e.segment !== null)
      .sort((a, b) => a.segment - b.segment || (a.name < b.name ? -1 : 1));

    for (const log of logs) {
      const file = progress.files.get(log.name) ?? { lines: 0, length: 0, done: false };
      progress.files.set(log.name, file);
      if (file.done) continue;
      const text = await folder.readText(log.name);
      if (text === null) continue;
      if (text.length < file.length) {
        file.lines = 0;
        file.length = 0;
      }
      const { lines, length } = completeLines(text);
      const fresh: ReceivedEntry[] = [];
      for (const line of lines.slice(file.lines)) {
        const header = HEADER.exec(line);
        if (header) progress.closedAt.set(log.segment - 1, Number(header[1]));
        else if (line) fresh.push({ data: line, origin: member });
      }
      file.lines = Math.max(file.lines, lines.length);
      file.length = length;
      if (fresh.length) sink.entries(fresh);
    }

    for (const log of logs) {
      const file = progress.files.get(log.name);
      const closed = progress.closedAt.get(log.segment);
      if (file && closed !== undefined && file.lines >= closed) file.done = true;
    }
  }

  /** The parcels `member` left for this member, line by line as they arrive. */
  private async readParcels(member: string, folder: FolderLike, progress: MemberProgress, sink: TransportSink): Promise<void> {
    const parcels = await folder.folder(PARCELS, false);
    if (!parcels) return;
    for (const file of await parcels.list()) {
      if (file.kind !== "file" || PARCEL.exec(file.name)?.[1] !== this.opts.memberId) continue;
      const taken = progress.parcels.get(file.name) ?? { lines: 0, size: -1, done: false };
      if (taken.done) continue;
      const size = await parcels.size(file.name);
      if (size === null || size === taken.size) continue;
      const text = await parcels.readText(file.name);
      if (text === null) continue;
      const { lines } = completeLines(text);
      const fresh = lines.slice(taken.lines).filter((l) => l && !l.startsWith("h1 "));
      progress.parcels.set(file.name, { lines: Math.max(taken.lines, lines.length), size, done: lines.includes(FILE_END) });
      if (fresh.length) sink.parcel?.(fresh.map((data) => ({ data, origin: member })));
    }
  }
}
