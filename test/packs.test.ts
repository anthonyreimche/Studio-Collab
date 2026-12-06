// A project-history pack cut into parcels small enough for a data channel and
// a relay's signal message, and put back together in any order.

import { describe, expect, it } from "vitest";
import { deriveRoom, makeRoomCode, sealEntry } from "../src/crypto/room";
import { toBase64Url } from "../src/crypto/base64";
import { MAX_PACK_BYTES, PACK_CHUNK_BYTES, PackAssembler, packParcels } from "../src/git/packs";

const HEAD = "a".repeat(40);

function bytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = (i * 31 + 7) & 0xff;
  return out;
}

describe("packParcels", () => {
  it("cuts a pack into parts that, sealed, fit a 64 KiB message", async () => {
    const room = await deriveRoom(makeRoomCode());
    const parts = [...packParcels("x1", { bytes: bytes(5 * PACK_CHUNK_BYTES + 10), head: HEAD, ref: "warm" })];
    expect(parts).toHaveLength(6);
    for (const body of parts) {
      const sealed = await sealEntry(room, { v: 1, kind: "parcel", by: "a".repeat(16), to: "b".repeat(16), body });
      expect(`parcel:${sealed}`.length).toBeLessThan(64 * 1024);
    }
  });

  it("still sends one part for an empty pack", () => {
    expect([...packParcels("x1", { bytes: new Uint8Array(0), head: HEAD, ref: "warm" })]).toHaveLength(1);
  });
});

describe("PackAssembler", () => {
  it("puts the parts back together in any order, per sender and transfer", () => {
    const pack = { bytes: bytes(3 * PACK_CHUNK_BYTES + 5), head: HEAD, ref: "warm" };
    const parts = [...packParcels("x1", pack)];
    const assembler = new PackAssembler();
    const got = [parts[2], parts[0], parts[3], parts[1]].map((p) => assembler.take(p, "ana"));
    expect(got.slice(0, 3)).toEqual([null, null, null]);
    expect(got[3]).toEqual({ transfer: "x1", pack });
    expect(assembler.take(parts[0], "ben")).toBeNull();
  });

  it("refuses a part bigger than a part may be, and forgets that transfer", () => {
    const assembler = new PackAssembler();
    const big = toBase64Url(bytes(PACK_CHUNK_BYTES + 1));
    expect(assembler.take({ t: "pack", x: "x1", i: 0, n: 2, head: HEAD, ref: "warm", d: big }, "ana")).toBeNull();
    const [, second] = packParcels("x1", { bytes: bytes(PACK_CHUNK_BYTES + 10), head: HEAD, ref: "warm" });
    expect(assembler.take(second, "ana")).toBeNull();
    expect(assembler.held()).toBe(0);
  });

  it("ignores repeats, parts that don't fit and packs over the limit", () => {
    const assembler = new PackAssembler();
    const [part] = [...packParcels("x1", { bytes: bytes(10), head: HEAD, ref: "warm" })];
    expect(assembler.take({ t: "pack", x: "x2", i: 0, n: 2, head: "nope", ref: "warm", d: "" }, "ana")).toBeNull();
    expect(assembler.take({ t: "pack", x: "x3", i: 5, n: 2, head: HEAD, ref: "warm", d: "" }, "ana")).toBeNull();
    expect(assembler.take({ t: "pack", x: "x4", i: 0, n: MAX_PACK_BYTES / PACK_CHUNK_BYTES + 2, head: HEAD, ref: "warm", d: "" }, "ana")).toBeNull();
    expect(assembler.take("junk", "ana")).toBeNull();
    expect(assembler.take(part, "ana")).not.toBeNull();
    expect(assembler.take(part, "ana")).toBeNull();
  });
});
