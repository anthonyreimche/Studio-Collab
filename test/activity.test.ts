// The activity feed: who changed what and when, newest first, built from the
// ops the room carries, kept short, and put in words.

import { describe, expect, it } from "vitest";
import { ActivityLog, caughtUpWords, describeActivity, entryOf, mergeBursts, type ActivityContext } from "../src/sync/activity";
import type { Op } from "../src/sync/state";

const P = "p:Day 1/IMG_0042.CR3";
const Q = "p:Day 1/IMG_0043.CR3";
const ANA = "aaaaaaaaaaaaaaaa";
const BEN = "bbbbbbbbbbbbbbbb";

const op = (by: string, seq: number, at: number, ch: Op["ch"]): Op => ({ v: 1, kind: "ops", by, name: "", seq, at: [at, by], ch, fp: {} });

const ctx: ActivityContext = {
  me: ANA,
  nameOf: (id) => (id === ANA ? "Ana" : id === BEN ? "Ben" : "Someone"),
  collectionName: (id) => (id === "0a0b0c0d" ? "Selects" : undefined),
  branchName: () => "warm look",
};

describe("ActivityLog", () => {
  it("lists ops newest first, once each", () => {
    const log = new ActivityLog();
    log.add(op(ANA, 1, 100, [[P, "rating", 3]]));
    log.add(op(BEN, 1, 300, [[P, "flag", "pick"]]));
    log.add(op(ANA, 2, 200, [[Q, "rating", 1]]));
    log.add(op(BEN, 1, 300, [[P, "flag", "pick"]]));
    expect(log.list().map((e) => [e.by, e.seq])).toEqual([
      [BEN, 1],
      [ANA, 2],
      [ANA, 1],
    ]);
  });

  it("keeps the newest few hundred, and no develop values", () => {
    const log = new ActivityLog(3);
    for (let i = 1; i <= 5; i++) log.add(op(ANA, i, i, [[P, "e/p/exposure", 0.5 * i]]));
    expect(log.list().map((e) => e.seq)).toEqual([5, 4, 3]);
    expect(log.list()[0].ch).toEqual([[P, "e/p/exposure", null]]);
  });

  it("keeps a few changes of a big op, with how many photos and phrases it had", () => {
    const log = new ActivityLog();
    const ch: Op["ch"] = [];
    for (let i = 0; i < 400; i++) ch.push([`p:Day 1/IMG_${i}.CR3`, "rating", 3], [`p:Day 1/IMG_${i}.CR3`, `kw/k${i}`, true]);
    log.add(op(ANA, 1, 1, ch));
    const [entry] = log.list();
    expect(entry.ch.length).toBeLessThanOrEqual(4);
    expect(entry.photos).toBe(400);
    expect(JSON.stringify(log.toJSON()).length).toBeLessThan(1000);
    expect(describeActivity(entry, ctx)).toEqual({
      who: "You",
      what: "rated them ★3, added “k0”, added “k1” and 398 more",
      where: "400 photos",
      photos: [],
    });
  });

  it("survives a round trip through the room's record", () => {
    const log = new ActivityLog();
    log.add(op(ANA, 1, 100, [[P, "rating", 3]]));
    const back = ActivityLog.fromJSON(JSON.parse(JSON.stringify(log.toJSON())));
    expect(back.list()).toEqual(log.list());
    expect(ActivityLog.fromJSON("junk").list()).toEqual([]);
  });
});

describe("describeActivity", () => {
  const text = (ch: Op["ch"], by = BEN) => describeActivity(entryOf(op(by, 1, 1, ch)), ctx);

  it("names one photo's changes and the photo", () => {
    expect(text([[P, "rating", 4], [P, "flag", "pick"]])).toEqual({
      who: "Ben",
      what: "rated it ★4, picked it",
      where: "IMG_0042.CR3",
      photos: [P],
    });
  });

  it("says how many photos a change to several touched, in the plural, and names them to select", () => {
    expect(text([[P, "label", "red"], [Q, "label", "red"]])).toEqual({
      who: "Ben",
      what: "labelled them red",
      where: "2 photos",
      photos: [P, Q],
    });
    const what = (ch: Op["ch"]) => text([...ch, ...ch.map(([, f, v]): Op["ch"][number] => [Q, f, v])]).what;
    expect(what([[P, "rating", 4]])).toBe("rated them ★4");
    expect(what([[P, "rating", 0]])).toBe("cleared their ratings");
    expect(what([[P, "stage", "edited"]])).toBe("moved them to Edited");
    expect(what([[P, "e/p/exposure", 1]])).toBe("changed their edits");
    expect(what([[P, "assignee", BEN]])).toBe("sent them to Ben");
  });

  it("names too many photos to select none of them", () => {
    const ch: Op["ch"] = Array.from({ length: 30 }, (_, i): Op["ch"][number] => [`p:IMG_${i}.CR3`, "rating", 2]);
    expect(text(ch).photos).toEqual([]);
  });

  it("says a branch was shared once, not also that it moved", () => {
    const e = "c:branch.01020304";
    expect(text([[e, "name", "warm"], [e, "owner", BEN], [e, "head", "a".repeat(40)]]).what).toBe("shared the branch “warm look”");
  });

  it("puts each kind of change in words", () => {
    const what = (ch: Op["ch"]) => text(ch).what;
    expect(what([[P, "rating", 0]])).toBe("cleared its rating");
    expect(what([[P, "flag", "reject"]])).toBe("rejected it");
    expect(what([[P, "kw/bride", true], [P, "kw/groom", false]])).toBe("added “bride”, removed “groom”");
    expect(what([[P, "stage", "edited"]])).toBe("moved it to Edited");
    expect(what([[P, "assignee", ANA]])).toBe("sent it to you");
    expect(what([[P, "assignee", ""]])).toBe("took it off everyone's list");
    expect(what([[P, "e/p/exposure", null], [P, "e/p/contrast", null]])).toBe("changed its edit");
    expect(what([[P, "col/0a0b0c0d", true]])).toBe("added it to Selects");
    expect(what([[P, "n/0000000a", { x: 0, y: 0, text: "hi", by: BEN, at: 1 }]])).toBe("left a note");
    expect(what([[P, "n/0000000a/r/0000000b", { text: "ok", by: BEN, at: 1 }]])).toBe("replied to a note");
    expect(what([[P, "n/0000000a/done", true]])).toBe("resolved a note");
    expect(what([["c:0a0b0c0d", "name", "Selects"]])).toBe("named a team collection “Selects”");
    expect(what([["c:branch.01020304", "head", "abc"]])).toBe("updated the branch “warm look”");
    expect(text([[P, "rating", 4]], ANA).who).toBe("You");
  });

  it("says once that photos were rated, flagged, labelled or sent, when each got its own value", () => {
    const keys = ["p:A.CR3", "p:B.CR3", "p:C.CR3", "p:D.CR3", "p:E.CR3"];
    const each = (field: string, values: Op["ch"][number][2][]) => keys.slice(0, values.length).map((k, i): Op["ch"][number] => [k, field, values[i]]);
    expect(text(each("rating", [1, 3, 2, 5, 4])).what).toBe("rated them");
    expect(text(each("flag", ["pick", "reject"])).what).toBe("flagged them");
    expect(text(each("label", ["red", "green"])).what).toBe("labelled them");
    expect(text(each("stage", ["culled", "edited"])).what).toBe("changed their stages");
    expect(text(each("assignee", [ANA, BEN])).what).toBe("changed who they're sent to");
    expect(text([...each("rating", [1, 3]), ...each("flag", ["pick", "pick"])]).what).toBe("rated them, picked them");
    const log = new ActivityLog();
    log.add(op(BEN, 1, 1, each("rating", [1, 3, 2])));
    const back = ActivityLog.fromJSON(JSON.parse(JSON.stringify(log.toJSON())));
    expect(describeActivity(back.list()[0], ctx).what).toBe("rated them");
  });

  it("says who changed how many photos while a member was away", () => {
    expect(caughtUpWords(["Ana"], 1)).toBe("Caught up: Ana changed 1 photo while you were away.");
    expect(caughtUpWords(["Ana", "Ben", "Cara"], 18)).toBe("Caught up: Ana, Ben and Cara changed 18 photos while you were away.");
    expect(caughtUpWords(["Ana", "Ben"], 0)).toBe("Caught up with what Ana and Ben changed while you were away.");
  });

  it("keeps a long list of changes short", () => {
    const what = text([
      [P, "rating", 4],
      [P, "flag", "pick"],
      [P, "label", "red"],
      [P, "kw/a", true],
      [P, "kw/b", true],
    ]).what;
    expect(what).toBe("rated it ★4, picked it, labelled it red and 2 more");
  });
});

describe("mergeBursts", () => {
  const keys = ["p:A.CR3", "p:B.CR3", "p:C.CR3", "p:D.CR3", "p:E.CR3"];
  /** One op per photo, a second apart, newest first as the feed lists them. */
  const burst = (by: string, field: string, values: Op["ch"][number][2][], extra: (i: number) => Op["ch"] = () => []) =>
    values
      .map((v, i) => entryOf(op(by, i + 1, 10_000 + i * 1000, [[keys[i], field, v], ...extra(i)])))
      .reverse();
  const lines = (entries: ReturnType<typeof entryOf>[]) => mergeBursts(entries).map((e) => describeActivity(e, ctx));

  it("puts a teammate's burst of changes to one photo after another in one line, each verb once", () => {
    expect(lines(burst(BEN, "rating", [3, 4, 5, 1, 2]))).toEqual([{ who: "Ben", what: "rated them", where: "5 photos", photos: [...keys].reverse() }]);
    expect(lines(burst(BEN, "rating", [3, 3, 3]))[0]).toMatchObject({ what: "rated them ★3", where: "3 photos" });
    expect(lines(burst(BEN, "flag", ["pick", "pick"]))[0]).toMatchObject({ what: "picked them", where: "2 photos" });
  });

  it("says the stage moved only where every photo in the line moved", () => {
    const culled = (i: number): Op["ch"] => [[keys[i], "stage", "culled"]];
    expect(lines(burst(BEN, "rating", [3, 4], culled))[0]).toMatchObject({ what: "rated them, moved them to Culled", where: "2 photos" });
    const first = (i: number): Op["ch"] => (i === 0 ? culled(i) : []);
    expect(lines(burst(BEN, "rating", [3, 4, 5], first))[0]).toMatchObject({ what: "rated them", where: "3 photos" });
  });

  it("keeps apart different people, different changes, a photo changed twice, and changes far apart", () => {
    const mixed = [...burst(BEN, "rating", [3]), ...burst(ANA, "rating", [4])];
    expect(lines(mixed)).toHaveLength(2);
    const kinds = [entryOf(op(BEN, 2, 11_000, [[keys[1], "label", "red"]])), entryOf(op(BEN, 1, 10_000, [[keys[0], "rating", 2]]))];
    expect(lines(kinds)).toHaveLength(2);
    const twice = [entryOf(op(BEN, 2, 11_000, [[keys[0], "rating", 4]])), entryOf(op(BEN, 1, 10_000, [[keys[0], "rating", 2]]))];
    expect(lines(twice).map((l) => l.what)).toEqual(["rated it ★4", "rated it ★2"]);
    const apart = [entryOf(op(BEN, 2, 10_000 + 5 * 60_000, [[keys[1], "rating", 4]])), entryOf(op(BEN, 1, 10_000, [[keys[0], "rating", 2]]))];
    expect(lines(apart)).toHaveLength(2);
  });

  it("leaves a change to no photo, or a line already cut short, as it is", () => {
    const named = [entryOf(op(BEN, 2, 11_000, [["c:0a0b0c0d", "name", "Selects"]])), entryOf(op(BEN, 1, 10_000, [["c:0b0b0c0d", "name", "Picks"]]))];
    expect(lines(named)).toHaveLength(2);
    const long: Op["ch"] = [[keys[0], "rating", 4], [keys[0], "flag", "pick"], [keys[0], "label", "red"], [keys[0], "kw/a", true], [keys[0], "kw/b", true]];
    const cut = [entryOf(op(BEN, 2, 11_000, long.map(([, f, v]): Op["ch"][number] => [keys[1], f, v]))), entryOf(op(BEN, 1, 10_000, long))];
    expect(lines(cut)).toHaveLength(2);
  });
});
