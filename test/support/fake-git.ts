// A project history for branch-sharing tests: commits as a graph in memory,
// branches, HEAD, and packs that hold the commits a ref adds over `have`
// (padded, so a long history makes a pack of many parts). Every call that
// writes is listed in `calls`, in order. A switch first commits the changes
// not yet committed on the branch it leaves, as core does. A switch, checkout
// or merge calls the write-back listeners around its write, as core does;
// `onWrite` stands for the write itself (a test writes the catalogue there).
// A branch name is refused as core refuses it: taken when a branch differs
// from it only by case, and bad when it holds a space, standing in for
// core's rules.

import type { GitPort } from "../../src/git/branches";
import type { GitMergeResult, GitNameProblem, GitStatus, GitWriteBackEvent, GitWriteResult } from "../../src/safelight";

interface Commit {
  oid: string;
  parents: string[];
}

const PADDING = 8 * 1024;
let made = 0;
const newOid = () => (++made).toString(16).padStart(40, "0");

const written = (): GitWriteResult => ({ savedFirst: null, restored: [], notInCatalogue: [], notInCommit: [], leftOut: [] });

export class FakeGit implements GitPort {
  readonly commits = new Map<string, Commit>();
  readonly refs = new Map<string, string>();
  branch: string | null = "main";
  initialized = true;
  busy = false;
  /** Photos changed since HEAD's commit; a commit clears it. */
  changed = 0;
  readOnly: GitStatus["readOnly"] = false;
  /** Thrown by the next pack, as core rejects. */
  packError: Error | null = null;
  readonly calls: string[] = [];
  readonly packs: { ref: string; have: string[]; commits: number }[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly will = new Set<(e: GitWriteBackEvent) => void | Promise<void>>();
  private readonly did = new Set<(e: GitWriteBackEvent & { ok: boolean }) => void | Promise<void>>();
  /** The write itself, between "will" and "did". */
  onWrite: (e: GitWriteBackEvent) => void | Promise<void> = () => {};

  private async writeBack(e: GitWriteBackEvent, move: () => void = () => {}): Promise<void> {
    for (const l of this.will) await l(e);
    this.notify();
    await this.onWrite(e);
    move();
    this.notify();
    for (const l of this.did) await l({ ...e, ok: true });
  }

  constructor(base?: FakeGit) {
    if (base) for (const [oid, c] of base.commits) this.commits.set(oid, c);
    const main = base?.refs.get("main");
    if (main) this.refs.set("main", main);
    else {
      const root = { oid: newOid(), parents: [] };
      this.commits.set(root.oid, root);
      this.refs.set("main", root.oid);
    }
  }

  /** Tell listeners the history changed, as core does after any change. */
  notify() {
    for (const l of this.listeners) l();
  }

  private oidOf(ref: string): string {
    const oid = this.refs.get(ref) ?? this.refs.get(`refs/remotes/${ref}`) ?? (this.commits.has(ref) ? ref : undefined);
    if (!oid) throw Object.assign(new Error(`No ${ref}`), { code: "not-found" });
    return oid;
  }

  private reach(starts: string[]): Set<string> {
    const seen = new Set<string>();
    const stack = [...starts];
    while (stack.length) {
      const oid = stack.pop()!;
      if (seen.has(oid)) continue;
      const c = this.commits.get(oid);
      if (!c) throw new Error(`missing ${oid}`);
      seen.add(oid);
      stack.push(...c.parents);
    }
    return seen;
  }

  /** A commit on the current branch (or `on`). */
  addCommit(on = this.branch ?? "main"): string {
    const c = { oid: newOid(), parents: [this.oidOf(on)] };
    this.commits.set(c.oid, c);
    this.refs.set(on, c.oid);
    this.notify();
    return c.oid;
  }

  async status(): Promise<GitStatus> {
    return {
      available: true,
      initialized: this.initialized,
      readOnly: this.readOnly,
      branch: this.branch,
      head: this.branch ? (this.refs.get(this.branch) ?? null) : null,
      changedPhotos: this.changed,
      changedOther: [],
      leftOut: [],
      busy: this.busy,
      author: { name: "Someone", email: "" },
    };
  }
  async head() {
    return { initialized: this.initialized, branch: this.branch, head: this.branch ? (this.refs.get(this.branch) ?? null) : null };
  }
  async init() {
    this.initialized = true;
    this.calls.push("init");
    this.notify();
    return { oid: this.refs.get("main")!, message: "", author: { name: "", email: "", timestamp: 0, timezoneOffset: 0 }, parents: [] };
  }
  async commit(message?: string) {
    this.changed = 0;
    this.calls.push(`commit ${message ?? ""}`.trim());
    const oid = this.addCommit();
    return { oid, message: message ?? "", author: { name: "", email: "", timestamp: 0, timezoneOffset: 0 }, parents: [] };
  }
  async log({ ref = "HEAD", limit }: { ref?: string; photoId?: string; limit?: number } = {}) {
    const oid = this.oidOf(ref === "HEAD" ? (this.branch ?? "main") : ref);
    return [...this.reach([oid])].slice(0, limit).map((o) => ({
      oid: o,
      message: "",
      author: { name: "", email: "", timestamp: 0, timezoneOffset: 0 },
      parents: this.commits.get(o)!.parents,
    }));
  }
  async checkout({ ref }: { ref: string; photoIds?: string[] }) {
    this.calls.push(`checkout ${this.oidOf(ref)}`);
    await this.writeBack({ kind: "checkout", ref: this.oidOf(ref) });
    return written();
  }
  branches = {
    list: async () => [...this.refs].filter(([n]) => !n.startsWith("refs/")).map(([name, head]) => ({ name, head, current: name === this.branch })),
    nameProblem: async (name: string): Promise<GitNameProblem | null> => {
      if (name.includes(" ")) return { code: "bad-name", message: "A name can't hold spaces." };
      const taken = [...this.refs.keys()].find((n) => !n.startsWith("refs/") && n.toLowerCase() === name.toLowerCase());
      return taken ? { code: "name-taken", message: `There is a branch called ${taken} already.` } : null;
    },
    create: async (name: string, from = "HEAD") => {
      const problem = await this.branches.nameProblem(name);
      if (problem) throw Object.assign(new Error(problem.message), { code: problem.code });
      this.calls.push(`create ${name} ${from}`);
      this.refs.set(name, this.oidOf(from === "HEAD" ? (this.branch ?? "main") : from));
      this.notify();
    },
    switch: async (name: string) => {
      this.calls.push(`switch ${name}`);
      this.oidOf(name);
      if (this.changed) await this.commit(`Before switching to ${name}`);
      await this.writeBack({ kind: "switch", ref: name }, () => void (this.branch = name));
      return written();
    },
    rename: async () => {},
    remove: async () => {},
  };
  async merge(ref: string): Promise<GitMergeResult> {
    this.calls.push(`merge ${ref}`);
    await this.writeBack({ kind: "merge", ref });
    const on = this.branch ?? "main";
    const c = { oid: newOid(), parents: [this.oidOf(on), this.oidOf(ref)] };
    this.commits.set(c.oid, c);
    this.refs.set(on, c.oid);
    this.notify();
    return { ...written(), kind: "merged", commit: c.oid, conflicts: [], notInCatalogue: ["x"] };
  }
  objects = {
    pack: async ({ ref, have = [] }: { ref: string; have?: string[] }) => {
      if (this.packError) throw this.packError;
      const head = this.oidOf(ref);
      const had = this.reach(have);
      const commits = [...this.reach([head])].filter((o) => !had.has(o)).map((o) => this.commits.get(o)!);
      this.packs.push({ ref, have, commits: commits.length });
      const text = JSON.stringify(commits.map((c) => ({ ...c, pad: "p".repeat(PADDING) })));
      return { bytes: new TextEncoder().encode(text), head, ref };
    },
    unpack: async (pack: { bytes: Uint8Array; head: string }, { as }: { as: string }) => {
      if (!as.includes("/")) throw new Error("Name it <who>/<branch>.");
      const commits = JSON.parse(new TextDecoder().decode(pack.bytes)) as Commit[];
      for (const c of commits) this.commits.set(c.oid, { oid: c.oid, parents: c.parents });
      this.reach([pack.head]);
      this.refs.set(`refs/remotes/${as}`, pack.head);
      this.calls.push(`unpack ${as}`);
      return { ref: `refs/remotes/${as}`, head: pack.head };
    },
  };
  onWillWriteBack(cb: (e: GitWriteBackEvent) => void | Promise<void>) {
    this.will.add(cb);
    return () => this.will.delete(cb);
  }
  onDidWriteBack(cb: (e: GitWriteBackEvent & { ok: boolean }) => void | Promise<void>) {
    this.did.add(cb);
    return () => this.did.delete(cb);
  }
  onChange(cb: () => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
}
