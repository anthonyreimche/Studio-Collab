// Project-history branches shared through the room. A member shares a branch
// of its project history (api.git): the room keeps its name, owner and head
// as fields of a room entity, "c:branch.<id>", which 1.0 members skip as a
// team collection they can't read. Only fields the owner wrote count, so no
// one can advertise a branch in another member's name. A teammate who wants
// it asks the owner with a parcel naming the commits it already has; the
// owner packs only what that leaves out and sends the pack back in parts,
// made as they go, one request per teammate and branch at a time. The owner
// serves only branches it shares.
//
// The room's sync follows one branch of each member's history, the "trunk":
// main, where every history starts, unless the room's maker had none and
// named the branch it was on (the room entity "c:room", field "trunk"). The
// branch a member happens to be on when it joins never becomes the trunk. On
// any other branch (a branch being tried, a new look) catalogue sync pauses
// both ways, so the branch's look stays out of the room and the room's changes
// stay out of the branch; back on the trunk, the room's values win. Core
// tells us before any switch writes the catalogue (onWillWriteBack), wherever
// the switch was made, so sync pauses before the first write; whether to
// resume is decided once it is done (onDidWriteBack). Another program moving
// HEAD tells core nothing, so HEAD is also read every few seconds. Trying a
// branch makes a branch of its own ("try/<owner>/<name>") from the trunk,
// switches to it, then checks the shared head out whole, which asks the
// workspace lock for the extension versions that commit recorded, so the
// render matches the owner's.

import type { GitAPI, GitMergeResult, GitStatus, GitWriteBackEvent } from "../safelight";
import type { Engine } from "../sync/engine";
import type { Change, FieldValue } from "../sync/state";
import { t } from "../i18n";
import { REFUSALS, gitWords, refusalShown, refusalWords } from "./errors";
import { MAX_PACK_BYTES, PackAssembler, packParcels } from "./packs";

/** What branch sharing needs of api.git. */
export type GitPort = Pick<
  GitAPI,
  "status" | "head" | "init" | "commit" | "log" | "branches" | "checkout" | "merge" | "objects" | "onChange" | "onWillWriteBack" | "onDidWriteBack"
>;

type EngineLike = Pick<Engine, "record" | "state" | "memberId" | "sendParcel" | "forgetParcel" | "nameOf" | "subscribe">;

export interface BranchShareOptions {
  git: GitPort;
  engine: EngineLike;
  /** The branch the room follows on this computer, kept per room: the
   *  room's, once heard, or the one followed after it was renamed here. */
  trunk: { get(): string; set(name: string): void };
  /** This computer made the room: where its history has no main, the branch
   *  it is on becomes the room's. */
  founding?: boolean;
  /** Before anything off the trunk is written to the catalogue: stop syncing it. */
  pause(): void;
  /** Back on the trunk: the room's values win. */
  resume(): Promise<void>;
  onChange(): void;
  /** How long a request waits for the next part of the owner's pack (for the
   *  first part, for an answer at all). */
  askTimeoutMs?: number;
  /** How often HEAD is read, to notice another program moving it. */
  headPollMs?: number;
}

export type FetchState = "idle" | "asking" | "receiving" | "failed";

export interface SharedBranch {
  id: string;
  name: string;
  owner: string;
  ownerName: string;
  head: string;
  mine: boolean;
  /** Photos changed and not yet saved on it: this member's branch, checked
   *  out here, with changes teammates don't get until it is saved. */
  unsaved: number;
  /** Its head is in this computer's history. */
  have: boolean;
  /** A teammate's branch whose head the branch this computer is on already
   *  holds: merging it would change nothing. */
  merged: boolean;
  state: FetchState;
  problem: string;
}

/** What took this member off the room's branch: a switch made in this
 *  window, the history moved by another program (each computer keeps its
 *  own), or the shoot opened on another branch. */
export type PauseCause = "here" | "elsewhere" | "launch";

export interface BranchesView {
  /** The project has a history this extension may use. */
  available: boolean;
  initialized: boolean;
  readOnly: GitStatus["readOnly"];
  /** The current branch; null while HEAD is detached. */
  branch: string | null;
  trunk: string;
  /** The room's branch was renamed or removed: offer to follow the current one. */
  trunkMissing: boolean;
  /** Off the trunk: catalogue sync is paused. */
  paused: boolean;
  pausedBy: PauseCause | null;
  /** What a running branch operation is doing, in words; "" for none. */
  working: string;
  /** This computer's branches, with whether each is shared. */
  local: { name: string; shared: boolean }[];
  shared: SharedBranch[];
  problem: string;
}

const ENTITY_PREFIX = "c:branch.";
const ENTITY = /^c:branch\.([0-9a-f]{8})$/;
const OID = /^[0-9a-f]{40}$/;
const MEMBER = /^[0-9a-f]{16}$/;
/** The most branch heads a request names as already here. */
const MAX_HAVES = 64;
/** Packs this computer makes and sends at once, for anyone. */
const MAX_SERVES = 2;
const TRY_PREFIX = "try/";
const ROOM_ENTITY = "c:room";
/** The branch core starts every history on. */
const DEFAULT_TRUNK = "main";
/** Through a shared folder an answer, or the next part, comes as fast as the
 *  sync tool carries files. */
const ASK_TIMEOUT_MS = 10 * 60_000;
/** A write-back whose "did" never comes stops holding sync after this. */
const WRITE_BACK_LIMIT_MS = 5 * 60_000;
/** How soon to look again when the history is busy while on the trunk. */
const BUSY_RETRY_MS = 500;
/** How far back from HEAD a shared head counts as merged. */
const MERGED_DEPTH = 1000;
/** Core tells of changes made through Safelight alone: another program
 *  (git itself) moving HEAD is noticed by reading it this often. */
const HEAD_POLL_MS = 3000;

const randomId = (bytes: number) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
const isObject = (v: FieldValue): v is { [key: string]: FieldValue } => typeof v === "object" && v !== null && !Array.isArray(v);

/** A name for git's refs: lower case letters, digits and dashes. */
function slug(text: string, fallback: string): string {
  const out = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24);
  return out || fallback;
}

interface RoomBranch {
  id: string;
  entity: string;
  name: string;
  owner: string;
  head: string;
}

interface Ask {
  branch: string;
  owner: string;
  name: string;
  /** Start the wait for the next part again. */
  heard(): void;
  resolve(head: string): void;
  reject(e: Error): void;
}

export class BranchShare {
  private readonly opts: BranchShareOptions;
  private status: GitStatus | null = null;
  /** The branch HEAD is on, as last read; null while detached. */
  private branch: string | null = null;
  private local: { name: string; head: string }[] = [];
  /** Commits known to be in this computer's history: its branches' heads and
   *  the shared heads fetched or found here. A request names them so the
   *  owner leaves out what they reach. */
  private readonly have = new Set<string>();
  /** The commits HEAD reaches, as far back as MERGED_DEPTH, and the HEAD
   *  they were read for. */
  private reached = new Set<string>();
  private reachedFrom: string | null = null;
  private readonly asks = new Map<string, Ask>();
  private readonly fetches = new Map<string, Promise<string>>();
  private readonly fetching = new Map<string, { state: FetchState; problem: string }>();
  private readonly assembler = new PackAssembler();
  /** Packs being sent, by "<requester>/<branch>", and transfers asked to stop. */
  private readonly serving = new Map<string, Promise<void>>();
  private readonly halted = new Set<string>();
  private paused = false;
  private pausedBy: PauseCause | null = null;
  /** The trunk the history was last read against; "" before the first read. */
  private followed = "";
  /** As the room's maker, the branch to name as the room's. */
  private founded: string | null = null;
  /** The branch the last switch made in this window went to. */
  private switchedTo: string | null = null;
  /** A write-back is under way: sync stays as it is until it ends. */
  private writingBack: ReturnType<typeof setTimeout> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private headPoll: ReturnType<typeof setInterval> | null = null;
  private working = "";
  private problem = "";
  private work: Promise<void> = Promise.resolve();
  private readonly offs: (() => void)[] = [];
  private stopped = false;

  constructor(opts: BranchShareOptions) {
    this.opts = opts;
  }

  /** Before the room's sync starts: hear of write-backs from now on, note the
   *  trunk, and pause at once when the history is on another branch, so
   *  nothing of that branch is ever compared with the room. */
  async prepare(): Promise<void> {
    const git = this.opts.git;
    this.offs.push(
      git.onWillWriteBack((e) => this.willWriteBack(e)),
      git.onDidWriteBack(() => this.didWriteBack()),
    );
    const head = await git.head().catch(() => null);
    if (!head?.initialized) return;
    this.branch = head.branch;
    if (this.opts.founding) this.founded = await this.makersTrunk(head.branch);
    if (head.branch !== this.trunk()) this.pauseFirst("launch");
  }

  /** The branch the room follows: the one followed here, else the room's,
   *  kept here once heard, else main. */
  private trunk(): string {
    const here = this.opts.trunk.get();
    if (here) return here;
    const named = this.opts.engine.state.value(ROOM_ENTITY, "trunk");
    if (typeof named === "string" && named && named.length <= 200) {
      this.opts.trunk.set(named);
      return named;
    }
    return DEFAULT_TRUNK;
  }

  /** As the room's maker, where this history has no main: the branch it is
   *  on, followed here from now on. */
  private async makersTrunk(current: string | null): Promise<string | null> {
    const local = await this.opts.git.branches.list().catch(() => []);
    if (local.some((b) => b.name === DEFAULT_TRUNK) || !current || current.startsWith(TRY_PREFIX)) return null;
    this.opts.trunk.set(current);
    return current;
  }

  /** Once the engine runs: name the room's branch as its maker, and follow
   *  the history's changes. */
  async start(): Promise<void> {
    if (this.founded && this.opts.engine.state.value(ROOM_ENTITY, "trunk") !== this.founded)
      this.opts.engine.record([[ROOM_ENTITY, "trunk", this.founded]]);
    this.offs.push(
      this.opts.git.onChange(() => void this.queueRefresh()),
      this.opts.engine.subscribe(() => {
        if (this.followed && this.trunk() !== this.followed) void this.queueRefresh();
      }),
    );
    this.headPoll = setInterval(() => void this.checkHead(), this.opts.headPollMs ?? HEAD_POLL_MS);
    await this.queueRefresh();
  }

  stop(): void {
    this.stopped = true;
    for (const off of this.offs.splice(0)) off();
    for (const timer of [this.writingBack, this.retry]) if (timer) clearTimeout(timer);
    if (this.headPoll) clearInterval(this.headPoll);
    for (const ask of this.asks.values()) ask.reject(new Error(t("Left the room")));
    this.asks.clear();
  }

  /** Resolves once queued refreshes and running serves are done. */
  async idle(): Promise<void> {
    for (;;) {
      const work = this.work;
      await work;
      await Promise.all(this.serving.values());
      if (this.work === work && this.serving.size === 0) return;
    }
  }

  private notify(): void {
    if (!this.stopped) this.opts.onChange();
  }

  private queueRefresh(): Promise<void> {
    this.work = this.work
      .then(() => this.refresh())
      .catch((e: unknown) => {
        this.problem = gitWords(e);
        this.notify();
      });
    return this.work;
  }

  private get me(): string {
    return this.opts.engine.memberId;
  }

  private willWriteBack(e: GitWriteBackEvent): void {
    const trunk = this.trunk();
    if (this.writingBack) clearTimeout(this.writingBack);
    this.writingBack = setTimeout(() => {
      this.writingBack = null;
      void this.queueRefresh();
    }, WRITE_BACK_LIMIT_MS);
    if (e.kind === "switch") this.switchedTo = e.ref ?? null;
    // A switch may leave the trunk; anything else writes into the branch HEAD
    // is on, which pauses only off the trunk.
    if (e.kind === "switch" || this.branch !== trunk) this.pauseFirst("here");
  }

  private didWriteBack(): Promise<void> {
    if (this.writingBack) clearTimeout(this.writingBack);
    this.writingBack = null;
    return this.queueRefresh();
  }

  /** Read the history's state; move the room's heads of this member's shared
   *  branches; pause or resume sync as the branch leaves or meets the trunk. */
  private async refresh(): Promise<void> {
    if (this.stopped) return;
    const git = this.opts.git;
    const status = await git.status();
    const moved = status.branch !== this.branch;
    this.status = status;
    this.branch = status.branch;
    if (!status.available || !status.initialized) {
      this.local = [];
      this.notify();
      return;
    }
    this.local = (await git.branches.list()).map((b) => ({ name: b.name, head: b.head }));
    for (const b of this.local) this.have.add(b.head);
    const trunk = this.trunk();
    if (status.head !== this.reachedFrom) {
      const head = status.head;
      this.reached = new Set(head ? (await git.log({ ref: head, limit: MERGED_DEPTH }).catch(() => [])).map((c) => c.oid) : []);
      this.reachedFrom = head;
    }
    this.advertiseHeads();
    for (const b of this.roomBranches()) if (!this.have.has(b.head) && (await this.hasCommit(b.head))) this.have.add(b.head);
    const off = status.branch !== trunk;
    const cause: PauseCause =
      trunk !== this.followed ? "launch" : this.writingBack || this.working || status.branch === this.switchedTo ? "here" : "elsewhere";
    this.followed = trunk;
    if (moved) this.switchedTo = null;
    if (off) {
      if ((moved || cause === "launch") && this.paused) this.pausedBy = cause;
      this.pauseFirst(cause);
    } else if (this.paused && !this.writingBack && !this.working) {
      if (status.busy) this.retryRefresh();
      else {
        this.paused = false;
        this.pausedBy = null;
        await this.opts.resume();
      }
    }
    this.notify();
  }

  /** Read HEAD alone, and look again where it moved or the history started
   *  without a word from core. */
  private async checkHead(): Promise<void> {
    if (this.stopped || this.writingBack || this.working) return;
    const head = await this.opts.git.head().catch(() => null);
    if (!head || this.stopped) return;
    if (head.initialized !== !!this.status?.initialized || (head.initialized && head.branch !== this.branch)) void this.queueRefresh();
  }

  private retryRefresh(): void {
    if (this.retry || this.stopped) return;
    this.retry = setTimeout(() => {
      this.retry = null;
      void this.queueRefresh();
    }, BUSY_RETRY_MS);
  }

  /** Put this member's branch heads in the room where they moved, or where
   *  someone else wrote over one. */
  private advertiseHeads(): void {
    const state = this.opts.engine.state;
    const moved: Change[] = [];
    for (const entity of state.entityKeys(ENTITY_PREFIX)) {
      if (!this.writtenBy(entity, ["name", "owner"], this.me) || state.value(entity, "owner") !== this.me) continue;
      if (state.value(entity, "deleted") === true && this.writtenBy(entity, ["deleted"], this.me)) continue;
      const local = this.local.find((l) => l.name === state.value(entity, "name"));
      if (local && (state.value(entity, "head") !== local.head || !this.writtenBy(entity, ["head"], this.me)))
        moved.push([entity, "head", local.head]);
    }
    if (moved.length) this.opts.engine.record(moved);
  }

  /** Whether member `by` wrote each of the entity's `fields` as they stand. */
  private writtenBy(entity: string, fields: string[], by: string): boolean {
    return fields.every((f) => this.opts.engine.state.stamp(entity, f)?.[1] === by);
  }

  private async hasCommit(oid: string): Promise<boolean> {
    if (this.have.has(oid)) return true;
    try {
      await this.opts.git.log({ ref: oid, limit: 1 });
      this.have.add(oid);
      return true;
    } catch {
      return false;
    }
  }

  /** The shared branches, each as its owner wrote it. */
  private roomBranches(): RoomBranch[] {
    const state = this.opts.engine.state;
    const out: RoomBranch[] = [];
    for (const entity of state.entityKeys(ENTITY_PREFIX)) {
      const id = ENTITY.exec(entity)?.[1];
      const name = state.value(entity, "name");
      const owner = state.value(entity, "owner");
      const head = state.value(entity, "head");
      if (!id || typeof owner !== "string" || !MEMBER.test(owner)) continue;
      if (!this.writtenBy(entity, ["name", "owner", "head"], owner)) continue;
      if (state.value(entity, "deleted") === true && this.writtenBy(entity, ["deleted"], owner)) continue;
      if (typeof name !== "string" || !name || typeof head !== "string" || !OID.test(head)) continue;
      out.push({ id, entity, name, owner, head });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  view(): BranchesView {
    const status = this.status;
    const trunk = this.trunk();
    const mine = new Set(this.roomBranches().filter((b) => b.owner === this.me).map((b) => b.name));
    return {
      available: !!status?.available,
      initialized: !!status?.initialized,
      readOnly: status?.readOnly ?? false,
      branch: status?.branch ?? null,
      trunk,
      trunkMissing: !!status?.initialized && this.local.length > 0 && !this.local.some((b) => b.name === trunk),
      paused: this.paused,
      pausedBy: this.paused ? this.pausedBy : null,
      working: this.working,
      local: this.local.map((b) => ({ name: b.name, shared: mine.has(b.name) })),
      shared: this.roomBranches().map((b) => ({
        id: b.id,
        name: b.name,
        owner: b.owner,
        ownerName: this.opts.engine.nameOf(b.owner),
        head: b.head,
        mine: b.owner === this.me,
        unsaved: b.owner === this.me && status?.branch === b.name ? this.unsaved(status) : 0,
        have: b.owner === this.me || this.have.has(b.head),
        merged: b.owner !== this.me && this.reached.has(b.head),
        state: this.fetching.get(b.id)?.state ?? "idle",
        problem: this.fetching.get(b.id)?.problem ?? "",
      })),
      problem: this.problem,
    };
  }

  /** Start the project's history. */
  async startHistory(): Promise<void> {
    await this.run(t("Starting the project history"), () => this.opts.git.init());
  }

  /** Let the room follow the branch HEAD is on now, after its old branch was
   *  renamed or removed. */
  async followCurrent(): Promise<void> {
    if (!this.branch) return;
    this.opts.trunk.set(this.branch);
    await this.queueRefresh();
  }

  private unsaved(status: GitStatus): number {
    return status.changedPhotos + (status.changedOther.length ? 1 : 0);
  }

  /** Save the branch HEAD is on when it is `name` and holds changes not yet
   *  committed: a teammate gets a branch as last saved. Resolves with how
   *  many photos' changes were saved. */
  private async saveIfCurrent(name: string, message: string): Promise<number> {
    const status = await this.opts.git.status();
    const unsaved = status.branch === name ? this.unsaved(status) : 0;
    if (unsaved) await this.opts.git.commit(message);
    return unsaved;
  }

  /** Share branch `name` of this computer's history with the room, saving it
   *  first where it is the branch HEAD is on and holds unsaved changes. */
  async share(name: string): Promise<{ id: string; saved: number }> {
    const saved = await this.saveIfCurrent(name, `Share ${name}`);
    await this.queueRefresh();
    const local = this.local.find((b) => b.name === name);
    if (!local) throw new Error(t("There is no branch “{name}” in this project's history.", { name }));
    const held = this.roomBranches().find((b) => b.owner === this.me && b.name === name);
    if (held) return { id: held.id, saved };
    const id = randomId(4);
    const entity = `${ENTITY_PREFIX}${id}`;
    this.opts.engine.record([
      [entity, "name", name],
      [entity, "owner", this.me],
      [entity, "head", local.head],
    ]);
    return { id, saved };
  }

  /** Save one of this member's shared branches, when it is checked out here
   *  with unsaved changes, so teammates get them; resolves with how many
   *  photos' changes were saved. */
  async update(id: string): Promise<number> {
    const b = this.roomBranches().find((x) => x.id === id && x.owner === this.me);
    if (!b) return 0;
    const saved = await this.saveIfCurrent(b.name, `Update ${b.name}`);
    await this.queueRefresh();
    return saved;
  }

  /** Stop sharing one of this member's branches. */
  unshare(id: string): void {
    const b = this.roomBranches().find((x) => x.id === id);
    if (b?.owner === this.me) this.opts.engine.record([[b.entity, "deleted", true]]);
  }

  /** Make sure the shared branch's head is in this computer's history; a
   *  second call while the first is under way waits for the same answer. */
  fetch(id: string): Promise<string> {
    const running = this.fetches.get(id);
    if (running) return running;
    const fetching = this.fetchNow(id).finally(() => this.fetches.delete(id));
    this.fetches.set(id, fetching);
    return fetching;
  }

  private async fetchNow(id: string): Promise<string> {
    const b = this.roomBranches().find((x) => x.id === id);
    if (!b) throw new Error(t("That branch isn't shared any more."));
    if (b.owner === this.me || (await this.hasCommit(b.head))) return b.head;
    this.fetching.set(id, { state: "asking", problem: "" });
    this.notify();
    try {
      const head = await this.request(b.owner, b.name, id);
      this.fetching.delete(id);
      this.notify();
      return head;
    } catch (e) {
      this.fetching.set(id, { state: "failed", problem: gitWords(e) });
      this.notify();
      throw e;
    }
  }

  /** Ask member `owner` for its branch `name`; resolves with the head once
   *  its pack is in. Gives up when the owner has been quiet too long, and
   *  tells it to stop sending. */
  async request(owner: string, name: string, branch = ""): Promise<string> {
    const transfer = randomId(8);
    const have = [...new Set([...this.have, ...this.local.map((b) => b.head)])].slice(-MAX_HAVES);
    const wait = this.opts.askTimeoutMs ?? ASK_TIMEOUT_MS;
    const done = new Promise<string>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const quiet = () => {
        if (!this.asks.delete(transfer)) return;
        this.assembler.drop(owner, transfer);
        void this.opts.engine.sendParcel(owner, [{ t: "stop", x: transfer }]).catch(() => {});
        reject(new Error(`${this.opts.engine.nameOf(owner)} stopped answering: they may be away. Try again once they're back.`));
      };
      const heard = () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(quiet, wait);
      };
      const settled = <T>(then: (value: T) => void) => (value: T) => {
        if (timer) clearTimeout(timer);
        then(value);
      };
      heard();
      this.asks.set(transfer, { branch, owner, name, heard, resolve: settled(resolve), reject: settled(reject) });
    });
    try {
      await this.opts.engine.sendParcel(owner, [{ t: "want", x: transfer, ref: name, have }]);
    } catch (e) {
      this.asks.get(transfer)?.reject(e instanceof Error ? e : new Error(String(e)));
      this.asks.delete(transfer);
    }
    return done;
  }

  /** A parcel from a teammate: a request for one of this member's shared
   *  branches, word that a pack arrived or should stop, a part of a pack
   *  asked for, or a refusal. */
  onParcel(body: FieldValue, from: string): void {
    if (!isObject(body)) return;
    const transfer = typeof body.x === "string" ? body.x.slice(0, 64) : "";
    if (body.t === "want") return this.serveOnce(body, from, transfer);
    if (body.t === "stop") {
      this.halted.add(`${from}/${transfer}`);
      return;
    }
    if (body.t === "got") {
      void this.opts.engine.forgetParcel(from, transfer).catch(() => {});
      return;
    }
    const ask = this.asks.get(transfer);
    if (!ask || ask.owner !== from) return;
    if (body.t === "nope") {
      this.asks.delete(transfer);
      ask.reject(new Error(refusalShown(typeof body.why === "string" ? body.why.slice(0, 200) : REFUSALS.failed)));
      return;
    }
    ask.heard();
    if (ask.branch && this.fetching.get(ask.branch)?.state === "asking") {
      this.fetching.set(ask.branch, { state: "receiving", problem: "" });
      this.notify();
    }
    const whole = this.assembler.take(body, from);
    if (!whole) return;
    this.asks.delete(transfer);
    this.opts.git.objects
      .unpack(whole.pack, { as: `${from}/${ask.name}` })
      .then((r) => {
        this.have.add(r.head);
        void this.opts.engine.sendParcel(from, [{ t: "got", x: transfer }]).catch(() => {});
        ask.resolve(r.head);
      })
      .catch((e: unknown) => ask.reject(e instanceof Error ? e : new Error(String(e))));
  }

  /** One pack per teammate and branch at a time, and only a few at all: a
   *  repeated request while one is being sent is dropped. */
  private serveOnce(want: { [key: string]: FieldValue }, from: string, transfer: string): void {
    const name = typeof want.ref === "string" ? want.ref : "";
    const key = `${from}/${name}`;
    if (this.serving.has(key)) return;
    if (this.serving.size >= MAX_SERVES) {
      void this.opts.engine.sendParcel(from, [{ t: "nope", x: transfer, why: REFUSALS.busy }]).catch(() => {});
      return;
    }
    const serve = this.serve(name, want.have, from, transfer).finally(() => this.serving.delete(key));
    this.serving.set(key, serve);
  }

  private async serve(name: string, haves: FieldValue | undefined, from: string, transfer: string): Promise<void> {
    const refuse = (why: string) => this.opts.engine.sendParcel(from, [{ t: "nope", x: transfer, why }]);
    try {
      const shared = this.roomBranches().some((b) => b.owner === this.me && b.name === name);
      if (!transfer || !shared) return await refuse(REFUSALS.notShared);
      const have: string[] = [];
      for (const oid of Array.isArray(haves) ? haves.slice(0, MAX_HAVES) : [])
        if (typeof oid === "string" && OID.test(oid) && (await this.hasCommit(oid))) have.push(oid);
      const pack = await this.opts.git.objects.pack({ ref: name, have });
      if (pack.bytes.length > MAX_PACK_BYTES) return await refuse(REFUSALS.tooLarge);
      const halted = this.halted;
      const id = `${from}/${transfer}`;
      function* parts() {
        for (const part of packParcels(transfer, pack)) {
          if (halted.has(id)) return;
          yield part;
        }
      }
      await this.opts.engine.sendParcel(from, parts(), transfer);
      halted.delete(id);
    } catch (e) {
      await refuse(refusalWords(e)).catch(() => {});
    }
  }

  private async run<T>(what: string, task: () => Promise<T>): Promise<T> {
    this.working = what;
    this.problem = "";
    this.notify();
    try {
      return await task();
    } catch (e) {
      this.problem = gitWords(e);
      throw e;
    } finally {
      this.working = "";
      await this.queueRefresh();
    }
  }

  private pauseFirst(cause: PauseCause): void {
    if (this.paused) return;
    this.paused = true;
    this.pausedBy = cause;
    this.opts.pause();
  }

  /** Open a shared branch: on a branch of its own made from the trunk, with
   *  the branch's commit checked out whole. Sync pauses first. */
  async tryBranch(id: string): Promise<void> {
    const head = await this.fetch(id);
    const b = this.roomBranches().find((x) => x.id === id);
    if (!b) return;
    await this.run(t("Opening {name}", { name: b.name }), async () => {
      this.pauseFirst("here");
      const git = this.opts.git;
      if (b.owner === this.me) {
        await git.branches.switch(b.name);
        return;
      }
      const owner = slug(this.opts.engine.nameOf(b.owner), b.owner.slice(0, 8));
      const branch = b.name.split("/").map((part) => slug(part, "branch")).join("/");
      const name = `${TRY_PREFIX}${owner}/${branch}`;
      if (!this.local.some((l) => l.name === name)) await git.branches.create(name, this.trunk());
      await git.branches.switch(name);
      await git.checkout({ ref: head });
    });
  }

  /** Make a branch of this computer's history from the look as it is now
   *  and switch to it, to work on a look apart from the room. Changes not yet
   *  committed are committed first, as a switch would, so the branch left and
   *  the new one both hold them; a name the history refuses, or one already
   *  taken, is refused before that. Sync pauses first. */
  async newBranch(name: string): Promise<void> {
    await this.run(t("Starting {name}", { name }), async () => {
      const git = this.opts.git;
      const problem = await git.branches.nameProblem(name);
      if (problem) throw Object.assign(new Error(problem.message), { code: problem.code });
      this.pauseFirst("here");
      if (this.unsaved(await git.status())) await git.commit(`Before switching to ${name}`);
      await git.branches.create(name, "HEAD");
      await git.branches.switch(name);
    });
  }

  /** Commit the look on the branch this computer is on. */
  async save(message: string): Promise<void> {
    await this.run(t("Saving"), () => this.opts.git.commit(message || undefined));
  }

  /** Back to the branch the room follows; sync resumes, the room's values
   *  winning. */
  async backToRoom(): Promise<void> {
    const trunk = this.trunk();
    await this.run(t("Going back to the room"), () => this.opts.git.branches.switch(trunk));
  }

  /** Merge a shared branch into the branch this computer is on. */
  async merge(id: string): Promise<GitMergeResult> {
    const head = await this.fetch(id);
    const b = this.roomBranches().find((x) => x.id === id);
    const message = b ? `Merge ${b.name} from ${this.opts.engine.nameOf(b.owner)}` : undefined;
    return this.run(b ? t("Merging {name}", { name: b.name }) : t("Merging the branch"), () => this.opts.git.merge(head, { message }));
  }
}
