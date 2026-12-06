// What every transport is to the engine: something that carries sealed
// entries (opaque strings) between members. A transport never opens an entry,
// never merges and never reads an op; it keeps its own place in the stream.
// A new transport (a cloud drive's API, say) is one more class like these.

export type TransportPhase = "connecting" | "live" | "offline" | "problem";

/** Sealed parcel entries, as a list or made one at a time. */
export type ParcelEntries = Iterable<string> | AsyncIterable<string>;

export interface TransportStatus {
  phase: TransportPhase;
  /** What went wrong, in the transport's words, for "offline" and "problem". */
  detail?: string;
}

export interface ReceivedEntry {
  data: string;
  /** Where it came from, when the transport knows: the member folder it was
   *  read from. The engine checks the entry's author against it. */
  origin?: string;
}

export interface TransportSink {
  entries(batch: ReceivedEntry[]): void;
  presence(data: string, origin?: string): void;
  status(status: TransportStatus): void;
  /** The medium lost what it held (a relay's data was wiped): publish the
   *  whole state again so members who join later still get it. */
  reset?(): void;
  /** A sealed signal for direct connections, from member `origin`. */
  signal?(data: string, origin?: string): void;
  /** The direct connections changed (see CollabTransport.links). */
  linksChanged?(): void;
  /** Sealed parcels for this member (CollabTransport.sendParcel). */
  parcel?(batch: ReceivedEntry[]): void;
}

/** A direct connection to one teammate (realtime/mesh.ts). */
export interface TransportLink {
  /** "failed": tried and not made, tried again now and then. */
  state: "connecting" | "open" | "failed";
  rttMs: number | null;
}

export interface CollabTransport {
  readonly kind: string;
  /** Live (a relay socket) or as fast as a sync tool carries files. */
  readonly realtime: boolean;
  /** Resolves once what is already there has been delivered to the sink. */
  start(sink: TransportSink): Promise<void>;
  /** Resolves once the entries are kept by the medium; rejects when they
   *  aren't, and the engine sends them again later. */
  publish(entries: string[]): Promise<void>;
  publishPresence(entry: string): Promise<void>;
  /** The window is closing: start writing this last presence now, ahead of
   *  anything still queued, and let nothing queued write over it. Where a
   *  medium has none, publishPresence is called without waiting. */
  farewell?(entry: string): void;
  /** Carry a sealed signal to the others, where the medium can. */
  publishSignal?(blob: string): Promise<void>;
  /** The direct connections to teammates, by member id, where there are any. */
  links?(): Record<string, TransportLink>;
  /** Carry sealed parcels to member `to` alone, without keeping them in the
   *  room's record: down a direct connection where there is one, else the
   *  medium's own way. `entries` is taken as it is made, so a big parcel is
   *  never held whole; `tag` names it for forgetParcel. Rejects where there is
   *  no way to that member now. */
  sendParcel?(to: string, entries: ParcelEntries, tag?: string): Promise<void>;
  /** Drop a parcel the medium still keeps for `to` once it has arrived. */
  forgetParcel?(to: string, tag: string): Promise<void>;
  /** What a compaction's snapshot covers: "room", the whole merged state,
   *  for a medium every member reads one record of (a relay); "own", the
   *  registers this member wrote last, for a medium where each member keeps
   *  its own log (a shared folder). */
  readonly compaction?: "room" | "own";
  /** Keep the sealed snapshot `entries` and drop what they stand in for: with
   *  "room", every entry up to `through` (the engine's place in the stream
   *  when the snapshot was made); with "own", this member's own older log. */
  compact?(entries: string[], through: number): Promise<void>;
  stop(): Promise<void>;
}
