// The room this computer is in, from setup to leaving: builds the transport
// the room is reached by, runs the engine, the catalogue sync and the branch
// sharing while the room's project is open, feeds presence, and answers the
// panel, the thumbnail badges and the review-note overlay.

import { deriveRoom, makeRoomCode, parseRoomCode, type Room } from "../crypto/room";
import {
  AUTO_STAGE_KEY,
  BADGE_ASSIGNEE_KEY,
  BADGE_STAGE_KEY,
  CODE_SECRET,
  HISTORY_NAME_KEY,
  NOTES_ON_PHOTO_KEY,
  REALTIME_KEY,
  TRUNKS_KEY,
  readPreference,
  readTrunk,
  writeTrunk,
  readRealtime,
  writeRealtime,
  type RealtimeSettings,
  memberIdFor,
  readAutoStage,
  readProfile,
  readRoom,
  socketOrigin,
  writeProfile,
  writeRoom,
  type Profile,
  type RoomConfig,
} from "../settings";
import { CatalogSync, type Stage } from "../sync/catalog-sync";
import { caughtUpWords, describeActivity, listed, mergeBursts, photoName, type ActivityContext, type ActivityLine } from "../sync/activity";
import { assignChanges, readAssignee, type Task } from "../sync/assign";
import { deleteNote, newNote, readNotes, replyTo, resolveNote, type ReviewNote } from "../sync/notes";
import { BranchShare, type BranchesView } from "../git/branches";
import { gitWords } from "../git/errors";
import { t } from "../i18n";
import {
  createCollection,
  deleteCollection,
  inCollection,
  isDeleted,
  listCollections,
  renameCollection,
  setMembership,
  type TeamCollection,
} from "../sync/collections";
import { Engine, type EngineView } from "../sync/engine";
import { FolderTransport } from "../transport/folder";
import { RelayTransport } from "../transport/relay";
import type { CollabTransport } from "../transport/types";
import { PUBLIC_STUN, type IceServer } from "../realtime/mesh";
import { MeshTransport } from "../realtime/mesh-transport";
import { NostrBus, PUBLIC_NOSTR_RELAYS } from "../realtime/nostr";
import { TrackerBus, PUBLIC_TRACKERS } from "../realtime/tracker";
import type { AppPorts, SocketAccess, Whereabouts } from "./ports";

export type SessionPhase = "idle" | "other-project" | "no-project" | "starting" | "running" | "problem";

export interface GridFilter {
  stage: Stage | "";
  collection: string;
  hideOthersEditing: boolean;
  assignedToMe: boolean;
}

export interface Preferences {
  badgeStage: boolean;
  badgeAssignee: boolean;
  notesOnPhoto: boolean;
}

/** Someone a photo can be sent to: this member first, as "You". */
export interface Teammate {
  id: string;
  name: string;
}

/** A note being placed: the photo, and the point once it is clicked. */
export interface NoteDraft {
  photoId: string;
  x: number;
  y: number;
}

export interface ActivityItem extends ActivityLine {
  key: string;
  at: number;
}

export interface SessionView {
  mainWindow: boolean;
  profile: Profile;
  room: RoomConfig | null;
  /** The room's id, which the folder and the relay know it by; not secret. */
  roomId: string;
  phase: SessionPhase;
  problem: string;
  engine: EngineView | null;
  relayMode: "socket" | "poll" | null;
  socketAccess: SocketAccess | "unavailable";
  collections: TeamCollection[];
  filter: GridFilter;
  realtime: RealtimeSettings;
  /** Direct connections can be made in this window. */
  directAvailable: boolean;
  /** Where the person is now: the panel's "this photo". */
  here: Whereabouts;
  /** This computer's member id in the room; "" outside one. */
  memberId: string;
  team: Teammate[];
  /** The project history's branches, where this extension may use it. */
  branches: BranchesView | null;
  /** What the last branch operation came to, in words. */
  branchNote: string;
  prefs: Preferences;
  noteDraft: NoteDraft | null;
  selectedNote: string;
  revision: number;
}

export interface PhotoInfo {
  stage: Stage;
  /** Names of others on this photo in Develop now. */
  editedBy: string[];
  /** Names of others looking at it now. */
  viewedBy: string[];
  waitingEdit: boolean;
  /** Who wrote the waiting edit; "Someone" when their name was never heard. */
  waitingEditBy: string;
  tooBig: boolean;
  collections: string[];
  /** The member it is sent to; "" for nobody. */
  assignee: string;
  assigneeName: string;
}

export type SetupChoice =
  | { transport: "folder"; folderToken: string; folderLabel: string }
  | { transport: "relay"; relayUrl: string };

const NO_FILTER: GridFilter = { stage: "", collection: "", hideOthersEditing: false, assignedToMe: false };

const PREFERENCE_KEYS = new Set([BADGE_STAGE_KEY, BADGE_ASSIGNEE_KEY, NOTES_ON_PHOTO_KEY]);

/** "BL" for "Ben Lee", "A" for "Ana". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  return (words.length > 1 ? words[0][0] + words[words.length - 1][0] : words[0][0]).toUpperCase();
}

export class CollabSession {
  private readonly ports: AppPorts;
  private engine: Engine | null = null;
  private sync: CatalogSync | null = null;
  private branches: BranchShare | null = null;
  private room: Room | null = null;
  private view: SessionView;
  private readonly listeners = new Set<() => void>();
  private readonly disposers: (() => void)[] = [];
  private running: Promise<void> = Promise.resolve();
  private filter: GridFilter = NO_FILTER;
  private filterTimer: ReturnType<typeof setTimeout> | null = null;
  private lastDevelopPhoto: string | null = null;
  /** This computer made the room, which hasn't run yet. */
  private founding = false;

  constructor(ports: AppPorts) {
    this.ports = ports;
    this.view = {
      mainWindow: ports.isMainWindow,
      profile: readProfile(ports.settings),
      room: readRoom(ports.settings),
      roomId: "",
      phase: "idle",
      problem: "",
      engine: null,
      relayMode: null,
      socketAccess: ports.sockets ? "not-allowed" : "unavailable",
      collections: [],
      filter: NO_FILTER,
      realtime: readRealtime(ports.settings),
      directAvailable: !!ports.createPeer,
      here: ports.whereabouts(),
      memberId: "",
      team: [],
      branches: null,
      branchNote: "",
      prefs: this.readPrefs(),
      noteDraft: null,
      selectedNote: "",
      revision: 0,
    };
  }

  private readPrefs(): Preferences {
    const s = this.ports.settings;
    return {
      badgeStage: readPreference(s, BADGE_STAGE_KEY),
      badgeAssignee: readPreference(s, BADGE_ASSIGNEE_KEY),
      notesOnPhoto: readPreference(s, NOTES_ON_PHOTO_KEY),
    };
  }

  /** With the person's agreement (a preference, on by default), the name
   *  they give the team is the one project history commits record. At start
   *  it fills only an empty name, so one set in Preferences stays. */
  private namePersonFromProfile(always: boolean): void {
    const name = readProfile(this.ports.settings).name;
    if (!name || !readPreference(this.ports.settings, HISTORY_NAME_KEY)) return;
    if (always ? this.ports.personName() !== name : !this.ports.personName()) this.ports.setPersonName(name);
  }

  /** Follow the settings and the open project; run the room when they agree. */
  start(): void {
    this.disposers.push(
      this.ports.settings.onChange((key) => {
        if (key === AUTO_STAGE_KEY || key === TRUNKS_KEY) return;
        if (PREFERENCE_KEYS.has(key)) return this.update({ prefs: this.readPrefs() });
        if (key === HISTORY_NAME_KEY) return this.namePersonFromProfile(true);
        if (key === REALTIME_KEY) {
          this.update({ realtime: readRealtime(this.ports.settings) });
          void this.restart();
          return;
        }
        this.update({ profile: readProfile(this.ports.settings), room: readRoom(this.ports.settings) });
      }),
      this.ports.onProjectChange(() => this.restart()),
      this.ports.onWhereaboutsChange(() => this.whereaboutsChanged()),
      this.ports.onEditStored((id) => void this.sync?.recordEdit(id)),
      this.ports.onWindowClose?.(() => this.engine?.leaveNow()) ?? (() => {}),
    );
    this.namePersonFromProfile(false);
    this.restart();
  }

  async dispose(): Promise<void> {
    for (const d of this.disposers.splice(0)) d();
    if (this.filterTimer) clearTimeout(this.filterTimer);
    await this.halt();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getView = (): SessionView => this.view;

  private update(patch: Partial<SessionView>): void {
    this.view = { ...this.view, ...patch, revision: this.view.revision + 1 };
    for (const l of this.listeners) l();
  }

  private refresh = (): void => {
    const engine = this.engine;
    const view = engine?.view() ?? null;
    this.update({
      engine: view,
      collections: engine ? listCollections(engine.state) : [],
      memberId: engine?.memberId ?? "",
      team: engine && view ? [{ id: engine.memberId, name: t("You") }, ...view.members.map((m) => ({ id: m.id, name: m.name }))] : [],
      branches: this.branches?.view() ?? null,
    });
    const shown = this.filter.collection;
    if (shown && this.engine && isDeleted(this.engine.state, shown)) {
      this.setFilter({ ...this.filter, collection: "" });
      return;
    }
    if (this.filterActive() && !this.filterTimer)
      this.filterTimer = setTimeout(() => {
        this.filterTimer = null;
        this.applyFilter();
      }, 500);
  };

  /** Stop whatever runs, then run the room if this window and project allow. */
  restart(): Promise<void> {
    this.running = this.running.then(async () => {
      await this.halt();
      const room = readRoom(this.ports.settings);
      if (!room) return this.update({ room: null, phase: "idle", problem: "", engine: null });
      if (!this.ports.isMainWindow) return this.update({ room, phase: "idle" });
      const project = this.ports.projectKey();
      if (!project) return this.update({ room, phase: "no-project" });
      if (room.project && room.project !== project) return this.update({ room, phase: "other-project" });
      await this.run(room);
    });
    return this.running;
  }

  private async halt(): Promise<void> {
    const sync = this.sync;
    const engine = this.engine;
    const branches = this.branches;
    this.sync = null;
    this.engine = null;
    this.branches = null;
    this.room = null;
    branches?.stop();
    sync?.stop();
    await engine?.stop();
    this.ports.setGridFilter(null);
  }

  private async transportFor(room: Room, config: RoomConfig, memberId: string) {
    if (config.transport === "folder") {
      const folder = await this.ports.openFolder(config.folderToken);
      if (typeof folder === "string") throw new Error(folder);
      const pollMs = this.ports.folderPollMs;
      return { mode: null, make: () => new FolderTransport({ root: folder, roomId: room.roomId, memberId, pollMs }) };
    }
    const sockets = this.ports.sockets;
    const socketAccess = sockets ? await sockets.status(socketOrigin(config.relayUrl)) : "unavailable";
    this.update({ socketAccess });
    const mode = socketAccess === "allowed" ? "socket" : "poll";
    if (mode === "poll" && !(await this.ports.network.hasAccess(config.relayUrl)))
      throw new Error(t("Allow the relay's address first: Safelight hasn't been allowed to reach it."));
    return {
      mode,
      make: (cursor: { get(): number; set(n: number): void }): CollabTransport =>
        new RelayTransport({
          baseUrl: config.relayUrl,
          roomId: room.roomId,
          token: room.relayToken,
          memberId,
          mode,
          fetch: (url, init) => this.ports.network.fetch(url, init),
          openSocket: (url) => this.ports.openSocket(url),
          cursor,
        }),
    } as const;
  }

  /** The room's code, from the settings or the keychain. */
  private async codeOf(config: RoomConfig): Promise<string> {
    if (!config.keychain) return config.code;
    const kept = await this.ports.secrets?.get(CODE_SECRET);
    const code = kept ? parseRoomCode(kept) : null;
    if (!code)
      throw new Error(t("The room code kept in this computer's keychain can't be read. Leave the room and join again with its code."));
    return code;
  }

  private async run(config: RoomConfig): Promise<void> {
    this.update({ room: config, phase: "starting", problem: "" });
    try {
      // Teammates may open one shared shoot folder: each computer keeps its own
      // catalogue and history, and the room carries the team's changes.
      await this.ports.keepOnThisComputer().catch((e: unknown) => {
        const why = e instanceof Error ? e.message : String(e);
        throw new Error(t("Safelight couldn't keep this project's catalogue on this computer, so the room didn't start: {why}", { why }));
      });
      const room = await deriveRoom(await this.codeOf(config));
      const memberId = memberIdFor(this.ports.settings, room.roomId);
      const durable = await this.transportFor(room, config, memberId);
      const transport = { mode: durable.mode, make: this.withDirect(durable.make, room, memberId) };
      let sync: CatalogSync | null = null;
      let branches: BranchShare | null = null;
      const engine = new Engine({
        room,
        memberId,
        name: () => readProfile(this.ports.settings).name || "Someone",
        transport: transport.make,
        store: this.ports.localStore,
        appVersion: this.ports.appVersion,
        onApplied: (applied, local) => sync?.applied(applied, local),
        onLoaded: () => sync?.recordOfflineChanges(),
        onParcel: (body, from) => branches?.onParcel(body, from),
      });
      const catalogSync = new CatalogSync({
        catalog: this.ports.catalog,
        engine,
        stepLabel: (authors) => `Studio Collab: ${listed(authors.map((id) => engine.nameOf(id))) || "the team"}`,
        undoLabel: (authors) =>
          authors.length === 1 ? `${engine.nameOf(authors[0])}'s changes` : "changes from the team",
        autoStage: () => readAutoStage(this.ports.settings),
      });
      sync = catalogSync;
      const git = this.ports.git;
      if (git)
        branches = new BranchShare({
          git,
          engine,
          trunk: {
            get: () => readTrunk(this.ports.settings, room.roomId),
            set: (name) => writeTrunk(this.ports.settings, room.roomId, name),
          },
          pause: () => catalogSync.pause(),
          resume: () => catalogSync.resume(),
          onChange: this.refresh,
          founding: this.founding,
        });
      this.engine = engine;
      this.sync = sync;
      this.branches = branches;
      this.room = room;
      this.update({ roomId: room.roomId });
      engine.subscribe(this.refresh);
      sync.subscribe(this.refresh);
      this.update({ relayMode: transport.mode });
      // Off the room's branch, sync is paused before the engine starts, so
      // the branch's look is never taken for offline changes.
      await branches?.prepare();
      await engine.start();
      await branches?.start();
      await sync.begin();
      const back = engine.caughtUp();
      if (back) this.ports.notify?.(caughtUpWords(back.authors.map((id) => engine.nameOf(id)), back.photos));
      this.whereaboutsChanged();
      this.founding = false;
      this.update({ phase: "running" });
      this.refresh();
    } catch (e) {
      await this.halt();
      this.update({ phase: "problem", problem: e instanceof Error ? e.message : String(e) });
    }
  }

  /** The durable transport with direct connections on top, where the window
   *  has WebRTC. */
  private withDirect(
    make: (cursor: { get(): number; set(n: number): void }) => CollabTransport,
    room: Room,
    memberId: string,
  ): (cursor: { get(): number; set(n: number): void }) => CollabTransport {
    const createPeer = this.ports.createPeer;
    if (!createPeer) return make;
    const settings = readRealtime(this.ports.settings);
    const iceServers: IceServer[] = [...(this.ports.iceServers ?? PUBLIC_STUN)];
    if (settings.turn)
      iceServers.push({ urls: settings.turn.url, username: settings.turn.username, credential: settings.turn.credential });
    const open = (url: string) => this.ports.openSocket(url);
    return (cursor) =>
      new MeshTransport({
        durable: make(cursor),
        room,
        memberId,
        createPeer,
        iceServers,
        publicBuses: settings.publicSignalling
          ? [new NostrBus(PUBLIC_NOSTR_RELAYS, open), new TrackerBus(PUBLIC_TRACKERS, open)]
          : [],
        mesh: this.ports.meshTiming,
      });
  }

  setRealtime(value: RealtimeSettings): void {
    writeRealtime(this.ports.settings, value);
  }

  private whereaboutsChanged(): void {
    const where = this.ports.whereabouts();
    this.update({ here: where });
    const engine = this.engine;
    const sync = this.sync;
    if (!engine || !sync) return;
    const photo = where.photoId ? (sync.keyFor(where.photoId) ?? "") : "";
    engine.setPresence({
      role: readProfile(this.ports.settings).role,
      module: where.module,
      photo,
      editing: !!where.developPhotoId && where.developPhotoId === where.photoId,
    });
    if (where.developPhotoId !== this.lastDevelopPhoto) {
      this.lastDevelopPhoto = where.developPhotoId;
      sync.flushDeferred();
    }
  }

  setProfile(profile: Profile): void {
    writeProfile(this.ports.settings, profile);
    this.update({ profile: readProfile(this.ports.settings) });
    this.namePersonFromProfile(true);
    this.whereaboutsChanged();
  }

  /** Make a room and enter it; resolves with its code. */
  async createRoom(choice: SetupChoice): Promise<string> {
    const code = makeRoomCode();
    this.founding = true;
    try {
      await this.joinRoom(code, choice);
    } catch (e) {
      this.founding = false;
      throw e;
    }
    return code;
  }

  async joinRoom(codeText: string, choice: SetupChoice): Promise<void> {
    const code = parseRoomCode(codeText);
    if (!code) throw new Error(t("That isn't a room code: it starts with slc1- and is 48 characters long."));
    const project = this.ports.projectKey();
    if (!project) throw new Error(t("Open the shoot's folder first: the room follows the project it was joined in."));
    const secrets = this.ports.secrets;
    const keychain = !!secrets && (await secrets.available());
    if (secrets && keychain) await secrets.set(CODE_SECRET, code);
    writeRoom(this.ports.settings, { code: keychain ? "" : code, keychain, project, ...choice });
    await this.restart();
  }

  async leaveRoom(): Promise<void> {
    const room = this.room;
    const config = readRoom(this.ports.settings);
    writeRoom(this.ports.settings, null);
    if (config?.keychain) await this.ports.secrets?.delete(CODE_SECRET);
    await this.restart();
    if (room) await this.ports.localStore.remove(room.roomId);
  }

  /** Point the room at the project open now, after it was opened elsewhere. */
  async useOpenProject(): Promise<void> {
    const room = readRoom(this.ports.settings);
    const project = this.ports.projectKey();
    if (!room || !project) return;
    writeRoom(this.ports.settings, { ...room, project });
    await this.restart();
  }

  pickFolder(): Promise<{ token: string; label: string } | null> {
    return this.ports.pickFolder(null);
  }

  autoStage(): boolean {
    return readAutoStage(this.ports.settings);
  }

  setAutoStage(on: boolean): void {
    this.ports.settings.set(AUTO_STAGE_KEY, on);
    this.update({});
  }

  async copyCode(): Promise<void> {
    const room = readRoom(this.ports.settings);
    if (room) await this.ports.copyText(await this.codeOf(room));
  }

  async allowRelay(relayUrl: string): Promise<boolean> {
    return this.ports.network.requestAccess(relayUrl);
  }

  async allowLiveConnection(relayUrl: string): Promise<SocketAccess | "unavailable"> {
    const sockets = this.ports.sockets;
    if (!sockets) return "unavailable";
    let access: SocketAccess;
    try {
      access = await sockets.requestAccess(socketOrigin(relayUrl));
    } catch (e) {
      this.update({ problem: e instanceof Error ? e.message : String(e) });
      return "not-allowed";
    }
    this.update({ socketAccess: access });
    if (access === "allowed") await this.restart();
    return access;
  }

  photoInfo(photoId: string): PhotoInfo | null {
    const sync = this.sync;
    const engine = this.engine;
    if (!sync || !engine) return null;
    const key = sync.keyFor(photoId);
    const members = engine.view().members;
    const here = members.filter((m) => m.fresh && key && m.photo === key);
    const waitingEdit = sync.deferred.has(photoId);
    const author = waitingEdit ? sync.editAuthor(photoId) : undefined;
    const assignee = readAssignee(sync.value(photoId, "assignee"));
    return {
      assignee,
      assigneeName: assignee ? (assignee === engine.memberId ? "you" : engine.nameOf(assignee)) : "",
      stage: sync.stageOf(photoId),
      editedBy: here.filter((m) => m.editing).map((m) => m.name),
      viewedBy: here.filter((m) => !m.editing).map((m) => m.name),
      waitingEdit,
      waitingEditBy: members.find((m) => m.id === author)?.name ?? t("Someone"),
      tooBig: sync.oversized.has(photoId),
      collections: listCollections(engine.state)
        .filter((c) => inCollection(sync, photoId, c.id))
        .map((c) => c.id),
    };
  }

  /** A member's name as the panel shows it: "You" for this member. */
  nameOf(memberId: string): string {
    const engine = this.engine;
    if (!engine) return t("Someone");
    return memberId === engine.memberId ? t("You") : engine.nameOf(memberId);
  }

  /** The file name of the photo a member's presence names, for the panel. */
  photoNameFor(key: string): string {
    return photoName(key);
  }

  /** Send the photos to a member ("" for nobody), for a task where given. */
  assign(photoIds: string[], memberId: string, task: Task | null): void {
    const sync = this.sync;
    sync?.recordFor(photoIds, (key, photoId) => assignChanges(key, memberId, task, sync.stageOf(photoId)));
  }

  /** The stage a thumbnail's badge shows; null outside a running room. */
  stageBadge(photoId: string): Stage | null {
    return this.sync && this.view.phase === "running" ? this.sync.stageOf(photoId) : null;
  }

  /** Who a thumbnail's badge says the photo is sent to: "you", a teammate's
   *  name, or "" for nobody. */
  assigneeBadge(photoId: string): string {
    const sync = this.sync;
    const engine = this.engine;
    if (!sync || !engine || this.view.phase !== "running") return "";
    const assignee = readAssignee(sync.value(photoId, "assignee"));
    return assignee ? (assignee === engine.memberId ? "you" : engine.nameOf(assignee)) : "";
  }

  notesFor(photoId: string): ReviewNote[] {
    const sync = this.sync;
    if (!sync) return [];
    const authors = sync.photoAuthors(photoId, "n/");
    return readNotes(sync.photoFields(photoId, "n/"), (field) => authors[field]);
  }

  /** Wait for a click on the photo open in Develop to place a note there. */
  startNote(photoId: string): void {
    this.update({ noteDraft: { photoId, x: -1, y: -1 }, selectedNote: "" });
  }

  /** The point clicked for the note being placed, 0 to 1 of the image. */
  placeNote(x: number, y: number): void {
    const draft = this.view.noteDraft;
    if (draft) this.update({ noteDraft: { ...draft, x, y } });
  }

  cancelNote(): void {
    if (this.view.noteDraft) this.update({ noteDraft: null });
  }

  /** Post the note being placed. */
  postNote(text: string): void {
    const draft = this.view.noteDraft;
    const engine = this.engine;
    if (!draft || draft.x < 0 || !engine || !text.trim()) return;
    let made = "";
    this.sync?.recordFor([draft.photoId], (key) => {
      const { id, change } = newNote(key, { x: draft.x, y: draft.y, text }, engine.memberId, Date.now());
      made = id;
      return [change];
    });
    this.update({ noteDraft: null, selectedNote: made });
  }

  selectNote(id: string): void {
    this.update({ selectedNote: this.view.selectedNote === id ? "" : id });
  }

  replyToNote(photoId: string, noteId: string, text: string): void {
    const engine = this.engine;
    if (engine && text.trim()) this.sync?.recordFor([photoId], (key) => [replyTo(key, noteId, text, engine.memberId, Date.now())]);
  }

  resolveNote(photoId: string, noteId: string, done: boolean): void {
    this.sync?.recordFor([photoId], (key) => [resolveNote(key, noteId, done)]);
  }

  deleteNote(photoId: string, noteId: string): void {
    const note = this.notesFor(photoId).find((n) => n.id === noteId);
    if (note) this.sync?.recordFor([photoId], (key) => deleteNote(key, note));
    if (this.view.selectedNote === noteId) this.update({ selectedNote: "" });
  }

  /** Who changed what, newest first, in words, a burst in one line. */
  activity(limit: number): ActivityItem[] {
    const engine = this.engine;
    if (!engine) return [];
    const collections = new Map(listCollections(engine.state).map((c) => [c.id, c.name]));
    const nameOf = (entity: string) => {
      const name = engine.state.value(entity, "name");
      return typeof name === "string" ? name : undefined;
    };
    const ctx: ActivityContext = {
      me: engine.memberId,
      nameOf: (id) => engine.nameOf(id),
      collectionName: (id) => collections.get(id),
      branchName: nameOf,
    };
    const lines: ActivityItem[] = [];
    for (const entry of mergeBursts(engine.activity())) {
      if (lines.length >= limit) break;
      const line = describeActivity(entry, ctx);
      if (line.what) lines.push({ ...line, key: `${entry.by}/${entry.seq}`, at: entry.at });
    }
    return lines;
  }

  /** The local photo a key names, if it is in this catalogue. */
  photoIdFor(key: string): string | undefined {
    return this.sync?.photoIdFor(key);
  }

  /** Select the photo a key names and make it the active one. */
  /** The local photos keys name, those in this catalogue. */
  photoIdsFor(keys: string[]): string[] {
    const sync = this.sync;
    return sync ? keys.flatMap((key) => sync.photoIdFor(key) ?? []) : [];
  }

  /** Open the one photo keys name, or select the several. */
  openPhotos(keys: string[]): void {
    const ids = this.photoIdsFor(keys);
    if (ids.length === 1) this.ports.openPhoto(ids[0]);
    else if (ids.length > 1) this.ports.selectPhotos(ids);
  }

  openPhoto(key: string): void {
    const id = this.sync?.photoIdFor(key);
    if (id) this.ports.openPhoto(id);
  }

  /** Run a branch operation, keeping what went wrong for the panel. Resolves
   *  whether it went through. */
  private async branch<T>(task: (b: BranchShare) => Promise<T>, note?: (result: T) => string): Promise<boolean> {
    const branches = this.branches;
    if (!branches) return false;
    this.update({ branchNote: "" });
    let done = false;
    try {
      const result = await task(branches);
      if (note) this.update({ branchNote: note(result) });
      done = true;
    } catch (e) {
      this.update({ branchNote: gitWords(e) });
    }
    this.refresh();
    return done;
  }

  followCurrentBranch = () => this.branch((b) => b.followCurrent());

  startHistory = () => this.branch((b) => b.startHistory());
  shareBranch = (name: string) =>
    this.branch(
      (b) => b.share(name),
      ({ saved }) =>
        saved
          ? t("Shared {name}, with your unsaved changes to {count} photos saved first.", { name, count: saved })
          : t("Shared {name} as last saved.", { name }),
    );
  updateBranch = (id: string, name: string) =>
    this.branch(
      (b) => b.update(id),
      (saved) =>
        saved
          ? t("Saved and shared your changes to {count} photos on {name}.", { name, count: saved })
          : t("{name} was already up to date.", { name }),
    );
  unshareBranch = (id: string) => this.branch(async (b) => b.unshare(id));
  fetchBranch = (id: string) => this.branch((b) => b.fetch(id));
  tryBranch = (id: string) => this.branch((b) => b.tryBranch(id));
  newBranch = (name: string) => this.branch((b) => b.newBranch(name.trim()));
  saveBranch = (message: string) => this.branch((b) => b.save(message.trim()), () => t("Saved to the branch."));
  backToRoom = () => this.branch((b) => b.backToRoom());
  mergeBranch = (id: string) =>
    this.branch(
      (b) => b.merge(id),
      (r) => {
        const parts = [
          r.kind === "up-to-date"
            ? t("Nothing to merge: you have all of it.")
            : t("Merged: {count} photos changed.", { count: r.restored.length }),
        ];
        if (r.conflicts.length)
          parts.push(t("{count} settings changed on both sides kept the newer change.", { count: r.conflicts.length }));
        if (r.notInCatalogue.length)
          parts.push(
            t("{count} photos aren't in this catalogue under the same id and stayed as they were.", { count: r.notInCatalogue.length }),
          );
        return parts.join(" ");
      },
    );

  setStage(photoIds: string[], stage: Stage): void {
    this.sync?.setStage(photoIds, stage);
  }

  markExported(photoId: string): void {
    this.sync?.markExported(photoId);
  }

  applyWaitingEdit(photoId: string): Promise<void> {
    return this.sync?.applyEdit(photoId) ?? Promise.resolve();
  }

  createCollection(name: string): string | null {
    return this.engine && name.trim() ? createCollection(this.engine, name) : null;
  }

  renameCollection(id: string, name: string): void {
    if (this.engine && name.trim()) renameCollection(this.engine, id, name);
  }

  deleteCollection(id: string): void {
    if (this.engine) deleteCollection(this.engine, id);
    if (this.filter.collection === id) this.setFilter({ ...this.filter, collection: "" });
  }

  setInCollection(photoIds: string[], id: string, member: boolean): void {
    if (this.engine && this.sync) setMembership(this.sync, this.engine, photoIds, id, member);
  }

  setFilter(filter: GridFilter): void {
    this.filter = filter;
    this.update({ filter });
    this.applyFilter();
  }

  private filterActive(): boolean {
    return !!(this.filter.stage || this.filter.collection || this.filter.hideOthersEditing || this.filter.assignedToMe);
  }

  private applyFilter(): void {
    const sync = this.sync;
    const engine = this.engine;
    if (!sync || !engine || !this.filterActive()) {
      this.ports.setGridFilter(null);
      return;
    }
    const { stage, collection, hideOthersEditing, assignedToMe } = this.filter;
    const editing = new Set(engine.view().members.filter((m) => m.fresh && m.editing).map((m) => m.photo));
    const me = engine.memberId;
    this.ports.setGridFilter((photoId) => {
      if (assignedToMe && readAssignee(sync.value(photoId, "assignee")) !== me) return false;
      if (stage && sync.stageOf(photoId) !== stage) return false;
      if (collection && !inCollection(sync, photoId, collection)) return false;
      if (hideOthersEditing && editing.has(sync.keyFor(photoId) ?? "")) return false;
      return true;
    });
  }
}
