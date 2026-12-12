// What went wrong with the project history, in a photographer's words. Every
// api.git call rejects with an Error whose `code` names the reason
// (GitErrorCode); a reason without words of its own keeps the core's message.

import { t } from "../i18n";
import type { GitErrorCode } from "../safelight";

export const WORDS: Partial<Record<GitErrorCode, string>> = {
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
  return words ? t(words) : e instanceof Error ? e.message : String(e);
}

/** What a teammate may be told when a branch can't be sent to it. They
 *  travel in English, and are translated under that key where they show. */
export const REFUSALS = {
  notFound: "That branch isn't in their history any more.",
  tooLarge: "That branch is too big to send this way.",
  noHistory: "Their project has no history open now.",
  failed: "They couldn't send that branch.",
  busy: "They're sending other branches: try again in a moment.",
  notShared: "That branch isn't shared.",
} as const;

const isRefusal = (why: string): boolean => Object.values<string>(REFUSALS).includes(why);

/** What a teammate is told when this computer can't send a branch: fixed
 *  sentences, never the local detail an error's message may hold. */
export function refusalWords(e: unknown): string {
  const code = gitCode(e);
  if (code === "not-found") return REFUSALS.notFound;
  if (code === "too-large") return REFUSALS.tooLarge;
  if (code === "not-initialized" || code === "no-project") return REFUSALS.noHistory;
  return REFUSALS.failed;
}

/** A refusal a teammate sent, as the panel shows it: in the language in use
 *  where it is one of these sentences, else as it came. */
export const refusalShown = (why: string): string => (isRefusal(why) ? t(why) : why);

/** Why history writes are off here, for a disabled control's tooltip; "" when
 *  they are on. */
export function readOnlyWords(readOnly: false | "read-only-folder" | "read-only-open" | "main-window-only"): string {
  const words = readOnly === false ? undefined : WORDS[readOnly];
  return words ? t(words) : "";
}
