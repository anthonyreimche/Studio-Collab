// Snapshots that stand in for a log after compaction, and parcels: what an
// opened entry may hold, and what taking a snapshot does to the merged state.

import { describe, expect, it } from "vitest";
import { readPayload } from "../src/sync/payload";
import { RoomState, type Op, type StateSnapshot } from "../src/sync/state";

const P = "p:Day 1/IMG_0001.CR3";
const ANA = "aaaaaaaaaaaaaaaa";
const BEN = "bbbbbbbbbbbbbbbb";

const op = (by: string, seq: number, at: number, ch: Op["ch"]): Op => ({ v: 1, kind: "ops", by, name: "", seq, at: [at, by], ch, fp: {} });

describe("snapshots", () => {
  it("carry each member's op count, so a member that lost its record goes on past it", () => {
    const state = new RoomState();
    state.apply(op(ANA, 1, 10, [[P, "rating", 2]]));
    state.apply(op(ANA, 2, 11, [[P, "rating", 3]]));
    state.apply(op(BEN, 1, 12, [[P, "flag", "pick"]]));
    expect(state.seenUpTo()).toEqual({ [ANA]: 2, [BEN]: 1 });

    const fresh = new RoomState();
    const snapshot: StateSnapshot = { v: 1, kind: "state", by: ANA, regs: state.registers(), fp: {}, seen: state.seenUpTo() };
    fresh.applySnapshot(snapshot);
    expect(fresh.value(P, "rating")).toBe(3);
    expect(fresh.highest(ANA)).toBe(2);
    expect(fresh.hasSeen(BEN, 1)).toBe(true);
    // An old op still in a log is skipped; a newer one is taken.
    expect(fresh.apply(op(ANA, 1, 10, [[P, "rating", 2]]))).toEqual([]);
    expect(fresh.apply(op(ANA, 3, 20, [[P, "rating", 5]]))).toEqual([{ entity: P, field: "rating", value: 5, by: ANA }]);
  });

  it("says who wrote each value taken, from the op or the register's stamp", () => {
    const state = new RoomState();
    const applied = state.applySnapshot({ v: 1, kind: "state", by: ANA, regs: [[P, "rating", 4, [5, BEN]]], fp: {} });
    expect(applied).toEqual([{ entity: P, field: "rating", value: 4, by: BEN }]);
  });

  it("reads a snapshot's op counts, dropping counts that don't fit", () => {
    const read = readPayload({
      v: 1,
      kind: "state",
      by: ANA,
      regs: [[P, "rating", 4, [5, ANA]]],
      seen: { [ANA]: 7, [BEN]: -1, x: 2.5, "": 3 },
    });
    expect(read).toMatchObject({ kind: "state", seen: { [ANA]: 7 } });
    expect(readPayload({ v: 1, kind: "state", by: ANA, regs: [] })).toMatchObject({ kind: "state", seen: {} });
  });

  it("lets the room's other entities through: shared branches sit under c:", () => {
    const read = readPayload({ v: 1, kind: "ops", by: ANA, seq: 1, at: [1, ANA], ch: [["c:branch.0a1b2c3d", "name", "warm"]], fp: {} });
    expect(read).toMatchObject({ kind: "ops" });
  });
});

describe("parcels", () => {
  it("are read with who sent them, who they are for, and their body", () => {
    expect(readPayload({ v: 1, kind: "parcel", by: ANA, to: BEN, body: { t: "want", ref: "warm" } })).toEqual({
      v: 1,
      kind: "parcel",
      by: ANA,
      to: BEN,
      body: { t: "want", ref: "warm" },
    });
  });

  it("are dropped without a recipient or a body", () => {
    expect(readPayload({ v: 1, kind: "parcel", by: ANA, body: {} })).toBeNull();
    expect(readPayload({ v: 1, kind: "parcel", by: ANA, to: BEN })).toBeNull();
    expect(readPayload({ v: 1, kind: "parcel", by: ANA, to: "", body: 1 })).toBeNull();
  });
});
