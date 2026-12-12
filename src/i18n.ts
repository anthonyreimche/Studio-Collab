// Studio Collab: a Safelight extension.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 or later;
// see LICENSE.

// The extension's words in the interface's language (Safelight 3.2.11). Text
// is keyed by its English, which Safelight looks up in locales/<code>.json.
// The parts below the panel (the session, the transports, the history) word
// what they report as they report it, through `t`. Until activate hands
// api.i18n over, as in their tests, the English shows, its plural forms from
// locales/en.json.

import english from "../locales/en.json";
import type { SafelightAPI } from "./safelight";

export type Values = Readonly<Record<string, string | number>>;
export type Translate = (key: string, values?: Values) => string;

type Plural = { other: string } & Partial<Record<Intl.LDMLPluralRule, string>>;

const PLURALS: Readonly<Record<string, Plural>> = english;
const englishRules = new Intl.PluralRules("en");

function inEnglish(key: string, values?: Values): string {
  const plural = Object.hasOwn(PLURALS, key) ? PLURALS[key] : undefined;
  const count = values?.count;
  const text = !plural ? key : typeof count === "number" ? (plural[englishRules.select(count)] ?? plural.other) : plural.other;
  return text.replace(/\{(\w+)\}/g, (token, name: string) => (values?.[name] === undefined ? token : String(values[name])));
}

let host: SafelightAPI["i18n"] | null = null;

/** Hand over api.i18n; null goes back to English. */
export function initI18n(i18n: SafelightAPI["i18n"] | null): void {
  host = i18n;
}

/** `key`'s text in the language in use now, its placeholders filled. */
export const t: Translate = (key, values) => (host ? host.t(key, values) : inEnglish(key, values));

/** In a component: `t`, and a redraw when the language changes. */
export function useT(): Translate {
  return host ? host.useT() : t;
}

/** "Ana, Ben and Cara", in the language in use. */
export function list(items: readonly string[]): string {
  const language = host?.language() ?? "en";
  return new Intl.ListFormat(language === "en" ? "en-CA" : language, { type: "conjunction" }).format(items);
}
