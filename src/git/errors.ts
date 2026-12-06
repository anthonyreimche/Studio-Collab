// What went wrong with the project history, in a photographer's words. Every
// api.git call rejects with an Error whose `code` names the reason
// (GitErrorCode); a reason without words of its own keeps the core's message.

import type { GitErrorCode } from "../safelight";

const WORDS: Partial<Record<GitErrorCode, string>> = {
  unavailable: "The project history isn't available in this window.",
  "not-open": "The project history isn't available in this window.",
  "no-project": "Open the shoot's folder first.",
  "not-initialized": "This project has no history yet: start one first.",
  "read-only-folder": "This project's folder is read-only, so its history can't be changed here.",
  "read-only-open": "This project is open read-only, so its history can't be changed here.",
  "main-window-only": "Only the main window changes the project history.",
  "author-needed": "Give your name first, at the top of this panel: the history records who saved each snapshot.",
  "not-found": "That branch or snapshot isn't in this project's history any more.",
  "name-taken": "There's already a branch with that name.",
  moved: "The history changed while that ran: try again.",
  "too-new": "That history was made by a newer Safelight.",
  "too-large": "That's too big to carry.",
  damaged: "What arrived couldn't be read: ask for it again.",
  cancelled: "Stopped.",
};

const isWorded = (v: string): v is GitErrorCode => Object.prototype.hasOwnProperty.call(WORDS, v);

/** The reason an api.git rejection carries, where it has words here; null
 *  for any other error. */
export function gitCode(e: unknown): GitErrorCode | null {
  if (!(e instanceof Error) || !("code" in e) || typeof e.code !== "string") return null;
  return isWorded(e.code) ? e.code : null;
}

/** An error from the history, worded for the panel. */
export function gitWords(e: unknown): string {
  const code = gitCode(e);
  const words = code ? WORDS[code] : undefined;
  return words ?? (e instanceof Error ? e.message : String(e));
}

/** What a teammate is told when this computer can't send a branch: fixed
 *  sentences, never the local detail an error's message may hold. */
export function refusalWords(e: unknown): string {
  const code = gitCode(e);
  if (code === "not-found") return "That branch isn't in their history any more.";
  if (code === "too-large") return "That branch is too big to send this way.";
  if (code === "not-initialized" || code === "no-project") return "Their project has no history open now.";
  return "They couldn't send that branch.";
}

/** Why history writes are off here, for a disabled control's tooltip; "" when
 *  they are on. */
export function readOnlyWords(readOnly: false | "read-only-folder" | "read-only-open" | "main-window-only"): string {
  return readOnly === false ? "" : (WORDS[readOnly] ?? "");
}
