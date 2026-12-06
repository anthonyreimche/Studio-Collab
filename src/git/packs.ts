// A project-history pack carried as parcels. A pack holds the whole of what a
// branch adds (the first holds its whole history) and comes out of api.git in
// one piece, so it is cut into parts that, sealed, fit a data channel's
// message and a relay's 64 KiB signal, and put back together on arrival in
// whatever order the parts came.

import { fromBase64Url, toBase64Url } from "../crypto/base64";
import type { FieldValue } from "../sync/state";

/** 24 KiB of pack, 32 KiB as base64: about 45 KiB once sealed. */
export const PACK_CHUNK_BYTES = 24 * 1024;
/** The most a pack carried this way may hold. */
export const MAX_PACK_BYTES = 64 * 1024 * 1024;

export interface PackLike {
  bytes: Uint8Array;
  head: string;
  ref: string;
}

/** One part: transfer `x`, part `i` of `n`, its bytes as base64url in `d`. */
interface PackPart {
  t: "pack";
  x: string;
  i: number;
  n: number;
  head: string;
  ref: string;
  d: string;
}

const OID = /^[0-9a-f]{40}$/;

/** The pack's parts, made one at a time as they are sent, so a big pack is
 *  never held as text whole. */
export function* packParcels(transfer: string, pack: PackLike): Generator<FieldValue> {
  const n = Math.max(1, Math.ceil(pack.bytes.length / PACK_CHUNK_BYTES));
  for (let i = 0; i < n; i++) {
    const d = toBase64Url(pack.bytes.subarray(i * PACK_CHUNK_BYTES, (i + 1) * PACK_CHUNK_BYTES));
    const part: PackPart = { t: "pack", x: transfer, i, n, head: pack.head, ref: pack.ref, d };
    yield { ...part };
  }
}

function readPart(body: FieldValue): PackPart | null {
  if (typeof body !== "object" || body === null || Array.isArray(body) || body.t !== "pack") return null;
  const { x, i, n, head, ref, d } = body;
  if (typeof x !== "string" || !x || x.length > 64 || typeof head !== "string" || !OID.test(head)) return null;
  if (typeof ref !== "string" || ref.length > 256 || typeof d !== "string") return null;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > Math.ceil(MAX_PACK_BYTES / PACK_CHUNK_BYTES)) return null;
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= n) return null;
  return { t: "pack", x, i, n, head, ref, d };
}

interface PartialPack {
  n: number;
  head: string;
  ref: string;
  parts: Map<number, Uint8Array>;
  bytes: number;
}

export class PackAssembler {
  private readonly partial = new Map<string, PartialPack>();
  private readonly finished = new Set<string>();

  /** Take a part from member `from`; the whole pack once its last part is in. */
  take(body: FieldValue, from: string): { transfer: string; pack: PackLike } | null {
    const part = readPart(body);
    const bytes = part ? fromBase64Url(part.d) : null;
    if (!part || !bytes) return null;
    const id = `${from}/${part.x}`;
    if (this.finished.has(id)) return null;
    // A part is at most one chunk, and the parts at most the largest pack:
    // a sender breaking either has its transfer dropped.
    if (bytes.length > PACK_CHUNK_BYTES) {
      this.partial.delete(id);
      this.finished.add(id);
      return null;
    }
    const held = this.partial.get(id) ?? { n: part.n, head: part.head, ref: part.ref, parts: new Map(), bytes: 0 };
    if (held.n !== part.n || held.head !== part.head || held.parts.has(part.i)) return null;
    if (held.bytes + bytes.length > MAX_PACK_BYTES) {
      this.partial.delete(id);
      this.finished.add(id);
      return null;
    }
    held.parts.set(part.i, bytes);
    held.bytes += bytes.length;
    this.partial.set(id, held);
    if (held.parts.size < held.n) return null;
    this.partial.delete(id);
    this.finished.add(id);
    const length = [...held.parts.values()].reduce((sum, b) => sum + b.length, 0);
    const whole = new Uint8Array(length);
    let at = 0;
    for (let i = 0; i < held.n; i++) {
      const chunk = held.parts.get(i) ?? new Uint8Array(0);
      whole.set(chunk, at);
      at += chunk.length;
    }
    return { transfer: part.x, pack: { bytes: whole, head: held.head, ref: held.ref } };
  }

  /** Forget the parts of a transfer that won't finish; later parts of it are
   *  ignored. */
  drop(from: string, transfer: string): void {
    this.partial.delete(`${from}/${transfer}`);
    this.finished.add(`${from}/${transfer}`);
  }

  /** How many transfers have parts held. */
  held(): number {
    return this.partial.size;
  }
}
