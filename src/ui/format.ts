// Words the panel and the presence bar share.

import type { BranchesView } from "../git/branches";
import type { ReviewNote } from "../sync/notes";
import type { Task } from "../sync/assign";
import type { Stage } from "../sync/catalog-sync";
import type { Role } from "../sync/payload";
import type { MemberView } from "../sync/engine";

export const ROLE_LABELS: Record<Role, string> = {
  shooter: "Shooter",
  culler: "Culler",
  editor: "Editor",
  exporter: "Exporter",
};

export const STAGE_LABELS: Record<Stage, string> = {
  shot: "Shot",
  culled: "Culled",
  edited: "Edited",
  exported: "Exported",
};

/** For a small thumbnail cell. */
export const STAGE_SHORT: Record<Stage, string> = {
  shot: "Sh",
  culled: "Cu",
  edited: "Ed",
  exported: "Ex",
};

export const TASK_LABELS: Record<Task, string> = {
  culling: "culling",
  editing: "editing",
  export: "export",
};

/** "just now", "40 s ago", "3 min ago", "2 h ago": whole minutes and hours
 *  gone by, never more than have. */
export function ago(at: number | null, now: number): string {
  if (at === null) return "not yet";
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 5) return "just now";
  if (s < 90) return `${s} s ago`;
  const m = Math.floor(s / 60);
  if (m < 90) return `${m} min ago`;
  return `${Math.floor(m / 60)} h ago`;
}

/** How far ahead a clock runs, in words. */
export function ahead(ms: number): string {
  const m = Math.round(ms / 60_000);
  return m < 90 ? `${m} min` : `${Math.round(m / 60)} h`;
}

/** How a teammate's changes reach this computer, in words: "direct, 12 ms",
 *  "relay" or "via folder, slower", and whether a direct connection is
 *  being set up meanwhile. */
export function linkLabel(m: Pick<MemberView, "link" | "rttMs" | "connecting">): string {
  if (m.link === "direct") return m.rttMs === null ? "direct" : `direct, ${m.rttMs} ms`;
  const path = m.link === "relay" ? "relay" : "via folder, slower";
  return m.connecting ? `${path} (connecting directly…)` : path;
}

/** Why a teammate's changes take the path linkLabel names, for its tooltip. */
export function linkTitle(m: Pick<MemberView, "name" | "link" | "rttMs" | "connecting" | "directFailed">): string {
  if (m.link === "direct") return `Connected directly to ${m.name}: changes arrive at once.`;
  const path = m.link === "relay" ? "the relay" : "the shared folder";
  if (m.connecting) return `Trying to connect directly to ${m.name}. Until then, changes go through ${path}, which is slower.`;
  if (m.directFailed)
    return `Couldn't connect directly to ${m.name}: a firewall or the network between you may block it. Changes go through ${path}, which is slower, and it keeps trying. A TURN server in the settings can get through such networks.`;
  return `Not connected directly to ${m.name}: changes go through ${path}, which is slower.`;
}

/** The line saying sync is paused off the room's branch, and its tooltip:
 *  what took this computer there, without saying the person chose a branch
 *  something else switched to. */
export function pausedLine(b: Pick<BranchesView, "branch" | "trunk" | "pausedBy">): { text: string; title: string } {
  const on = b.branch ?? "an older snapshot";
  const back = `Back to the room switches to ${b.trunk}, and the room's changes are written over what this shows.`;
  if (b.pausedBy === "elsewhere")
    return {
      text: `Another program moved this shoot to ${on}: changes here and the room's wait until you go back.`,
      title: `This window didn't switch it: another program moved its project history. ${back}`,
    };
  if (b.pausedBy === "launch")
    return {
      text: `On ${on}, not the room's branch: changes here and the room's wait until you go back.`,
      title: `The shoot opened on ${on}. ${back}`,
    };
  return { text: `On ${on}: your changes stay on it, and the room's wait until you go back.`, title: back };
}

/** A note's row in the list: who left it and when, its newest reply and who
 *  resolved it; on hover, the whole thread. `nameOf` gives "You" for this
 *  computer's member. */
export function noteLine(note: ReviewNote, nameOf: (memberId: string) => string, now: number): { detail: string; title: string } {
  const last = note.replies.at(-1);
  const count = note.replies.length;
  const reply = last ? `${count > 1 ? `${count} replies · ` : ""}${nameOf(last.by)}: ${last.text}` : "";
  const resolved = note.done ? (note.resolvedBy ? `${nameOf(note.resolvedBy)} resolved it` : "Resolved") : "";
  return {
    detail: [`${nameOf(note.by)}, ${ago(note.at, now)}`, reply, resolved].filter(Boolean).join(" · "),
    title: [note.text, ...note.replies.map((r) => `${nameOf(r.by)}: ${r.text}`), resolved].filter(Boolean).join("\n"),
  };
}

/** What a member is doing, from its module and whether it is editing. */
export function activity(module: string, editing: boolean, role: Role | ""): string {
  if (editing) return "editing";
  if (module === "library") return role === "culler" || role === "" ? "culling" : "browsing";
  if (module === "develop") return "looking at";
  return module ? `in ${module}` : "here";
}
