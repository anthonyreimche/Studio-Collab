// An in-memory medium for engine tests: every member's transport shares one
// list of entries. It can drop a member offline, deliver everything twice, or
// deliver in reverse, the way slow and duplicating sync tools do. It carries
// parcels to the member they are for, and compacts like a relay: a snapshot
// is added and every entry up to the compacting member's place is dropped.

import type { CollabTransport, ParcelEntries, TransportSink } from "../../src/transport/types";
import type { Cursor } from "../../src/sync/engine";

export class Hub {
  /** null where an entry was dropped by a compaction. */
  readonly entries: ({ data: string; origin: string } | null)[] = [];
  readonly parcels: { to: string; from: string; data: string }[] = [];
  readonly transports = new Set<HubTransport>();
  duplicate = false;
  reverse = false;
  /** Entries pushed past this stay unseen until `release`. */
  holding = false;

  transport(member: string, cursor: Cursor): HubTransport {
    const t = new HubTransport(this, member, cursor);
    this.transports.add(t);
    return t;
  }

  deliverAll(): void {
    if (this.holding) return;
    for (const t of this.transports) t.deliver();
  }

  release(): void {
    this.holding = false;
    this.deliverAll();
  }

  /** Forget every entry, as a relay that lost its data. */
  wipe(): void {
    this.entries.length = 0;
    for (const t of this.transports) t.wiped();
  }
}

export class HubTransport implements CollabTransport {
  readonly kind = "hub";
  readonly realtime = true;
  readonly compaction = "room";
  online = true;
  sink: TransportSink | null = null;
  published = 0;

  constructor(
    private readonly hub: Hub,
    readonly member: string,
    private readonly cursor: Cursor,
  ) {}

  async start(sink: TransportSink): Promise<void> {
    this.sink = sink;
    sink.status({ phase: "live" });
    this.deliver();
  }

  async stop(): Promise<void> {
    this.hub.transports.delete(this);
    this.sink = null;
  }

  async publish(entries: string[]): Promise<void> {
    if (!this.online) throw new Error("offline");
    this.published += entries.length;
    this.hub.entries.push(...entries.map((data) => ({ data, origin: this.member })));
    this.hub.deliverAll();
  }

  async publishPresence(entry: string): Promise<void> {
    if (!this.online) throw new Error("offline");
    for (const t of this.hub.transports) if (t !== this) t.sink?.presence(entry, this.member);
  }

  async sendParcel(to: string, entries: ParcelEntries): Promise<void> {
    if (!this.online) throw new Error("offline");
    for await (const data of entries) {
      this.hub.parcels.push({ to, from: this.member, data });
      for (const t of this.hub.transports) if (t.member === to && t.online) t.sink?.parcel?.([{ data, origin: this.member }]);
    }
  }

  async compact(entries: string[], through: number): Promise<void> {
    await this.publish(entries);
    for (let i = 0; i < through; i++) this.hub.entries[i] = null;
  }

  deliver(): void {
    if (!this.online || !this.sink) return;
    const from = this.cursor.get();
    let fresh = this.hub.entries.slice(from).filter((e) => e !== null);
    if (fresh.length === 0) return;
    this.cursor.set(this.hub.entries.length);
    if (this.hub.reverse) fresh = [...fresh].reverse();
    this.sink.entries(fresh);
    if (this.hub.duplicate) this.sink.entries(fresh);
  }

  wiped(): void {
    if (this.cursor.get() > this.hub.entries.length) {
      this.cursor.set(0);
      this.sink?.reset?.();
    }
  }

  goOnline(): void {
    this.online = true;
    this.sink?.status({ phase: "live" });
    this.deliver();
  }
}
