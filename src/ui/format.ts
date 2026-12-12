// Words the panel and the presence bar share. The label tables keep the
// English, the key each is translated under where it shows.

import type { BranchesView } from "../git/branches";
import { t } from "../i18n";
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

/** The grid filter's choice of one stage. */
export const STAGE_FILTER_LABELS: Record<Stage, string> = {
  shot: "Only shot",
  culled: "Only culled",
  edited: "Only edited",
  exported: "Only exported",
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
  if (at === null) return t("not yet");
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 5) return t("just now");
  if (s < 90) return t("{seconds} s ago", { seconds: s });
  const m = Math.floor(s / 60);
  if (m < 90) return t("{minutes} min ago", { minutes: m });
  return t("{hours} h ago", { hours: Math.floor(m / 60) });
}

/** How far ahead a clock runs, in words. */
export function ahead(ms: number): string {
  const m = Math.round(ms / 60_000);
  return m < 90 ? t("{minutes} min", { minutes: m }) : t("{hours} h", { hours: Math.round(m / 60) });
}

/** How a teammate's changes reach this computer, in words: "direct, 12 ms",
 *  "relay" or "via folder, slower", and whether a direct connection is
 *  being set up meanwhile. */
export function linkLabel(m: Pick<MemberView, "link" | "rttMs" | "connecting">): string {
  if (m.link === "direct") return m.rttMs === null ? t("direct") : t("direct, {ms} ms", { ms: m.rttMs });
  if (m.link === "relay") return m.connecting ? t("relay (connecting directly…)") : t("relay");
  return m.connecting ? t("via folder, slower (connecting directly…)") : t("via folder, slower");
}

/** Why a teammate's changes take the path linkLabel names, for its tooltip. */
export function linkTitle(m: Pick<MemberView, "name" | "link" | "rttMs" | "connecting" | "directFailed">): string {
  const name = { name: m.name };
  if (m.link === "direct") return t("Connected directly to {name}: changes arrive at once.", name);
  const relay = m.link === "relay";
  if (m.connecting)
    return relay
      ? t("Trying to connect directly to {name}. Until then, changes go through the relay, which is slower.", name)
      : t("Trying to connect directly to {name}. Until then, changes go through the shared folder, which is slower.", name);
  if (m.directFailed)
    return relay
      ? t(
          "Couldn't connect directly to {name}: a firewall or the network between you may block it. Changes go through the relay, which is slower, and it keeps trying. A TURN server in the settings can get through such networks.",
          name,
        )
      : t(
          "Couldn't connect directly to {name}: a firewall or the network between you may block it. Changes go through the shared folder, which is slower, and it keeps trying. A TURN server in the settings can get through such networks.",
          name,
        );
  return relay
    ? t("Not connected directly to {name}: changes go through the relay, which is slower.", name)
    : t("Not connected directly to {name}: changes go through the shared folder, which is slower.", name);
}

/** The line saying sync is paused off the room's branch, and its tooltip:
 *  what took this computer there, without saying the person chose a branch
 *  something else switched to. */
export function pausedLine(b: Pick<BranchesView, "branch" | "trunk" | "pausedBy">): { text: string; title: string } {
  const names = { branch: b.branch ?? t("an older snapshot"), trunk: b.trunk };
  if (b.pausedBy === "elsewhere")
    return {
      text: t("Another program moved this shoot to {branch}: changes here and the room's wait until you go back.", names),
      title: t(
        "This window didn't switch it: another program moved its project history. Back to the room switches to {trunk}, and the room's changes are written over what this shows.",
        names,
      ),
    };
  if (b.pausedBy === "launch")
    return {
      text: t("On {branch}, not the room's branch: changes here and the room's wait until you go back.", names),
      title: t(
        "The shoot opened on {branch}. Back to the room switches to {trunk}, and the room's changes are written over what this shows.",
        names,
      ),
    };
  return {
    text: t("On {branch}: your changes stay on it, and the room's wait until you go back.", names),
    title: t("Back to the room switches to {trunk}, and the room's changes are written over what this shows.", names),
  };
}

/** A note's row in the list: who left it and when, its newest reply and who
 *  resolved it; on hover, the whole thread. `nameOf` gives "You" for this
 *  computer's member. */
export function noteLine(note: ReviewNote, nameOf: (memberId: string) => string, now: number): { detail: string; title: string } {
  const last = note.replies.at(-1);
  const count = note.replies.length;
  const reply = last ? `${count > 1 ? `${t("{count} replies", { count })} · ` : ""}${nameOf(last.by)}: ${last.text}` : "";
  const resolved = note.done ? (note.resolvedBy ? t("{name} resolved it", { name: nameOf(note.resolvedBy) }) : t("Resolved")) : "";
  return {
    detail: [`${nameOf(note.by)}, ${ago(note.at, now)}`, reply, resolved].filter(Boolean).join(" · "),
    title: [note.text, ...note.replies.map((r) => `${nameOf(r.by)}: ${r.text}`), resolved].filter(Boolean).join("\n"),
  };
}

/** What a member is doing, from its module and whether it is editing, and
 *  the photo it is on when it is on one. */
export function doing(module: string, editing: boolean, role: Role | "", photo: string | null): string {
  if (photo === null) {
    if (module === "library") return role === "culler" || role === "" ? t("culling") : t("browsing");
    if (module === "develop") return t("looking at");
    return module ? t("in {module}", { module }) : t("here");
  }
  if (editing) return t("editing {photo}", { photo });
  if (module === "library") return role === "culler" || role === "" ? t("culling {photo}", { photo }) : t("browsing {photo}", { photo });
  if (module === "develop") return t("looking at {photo}", { photo });
  return module ? t("in {module} {photo}", { module, photo }) : t("here {photo}", { photo });
}
