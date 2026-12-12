// @vitest-environment jsdom
// Studio Collab in the interface's language (Safelight 3.2.11, #326). Its text
// is keyed by the English: the panel, the session and the parts below it word
// what they show through src/i18n.ts, and what the extension registers (the
// panel's title, its preferences, the export step) Safelight translates under
// the same keys. Every locale file translates every key the extension words,
// found in its source; en.json holds only the English plural forms. Undo's
// step names and the sentences sent to teammates stay English.

import { webcrypto } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import nodeDataChannel from "node-datachannel";
import manifest from "../safelight.json";
import { PROBLEMS } from "../src/app/host-ports";
import { CollabSession } from "../src/app/session";
import { REFUSALS, WORDS } from "../src/git/errors";
import { initI18n } from "../src/i18n";
import { initRuntime } from "../src/rt";
import type { SafelightAPI } from "../src/safelight";
import { PREFERENCE_FIELDS } from "../src/settings";
import { LABEL_NAMES, STAGE_NAMES, caughtUpWords } from "../src/sync/activity";
import { AUTH_DETAIL } from "../src/transport/relay";
import { CollabPanel } from "../src/ui/CollabPanel";
import { ROLE_LABELS, STAGE_FILTER_LABELS, STAGE_LABELS, STAGE_SHORT, TASK_LABELS } from "../src/ui/format";
import { fakeHost, fakeUi } from "./support/fake-ui";
import { portsRig } from "./support/ports";

type Plural = { other: string } & Partial<Record<Intl.LDMLPluralRule, string>>;
type Message = string | Plural;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOCALES = join(ROOT, "locales");
const locale = (code: string): Record<string, Message> => JSON.parse(readFileSync(join(LOCALES, `${code}.json`), "utf8"));
const forms = (message: Message): string[] => (typeof message === "string" ? [message] : Object.values(message).filter((f) => f !== undefined));
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sources(path);
    return /\.tsx?$/.test(e.name) && !e.name.endsWith(".d.ts") ? [path] : [];
  });
}

/** Every key the extension words: each t("…") in its source, the tables of
 *  English it translates entry by entry, and what it registers. */
function wordedKeys(): Set<string> {
  const keys = new Set<string>([manifest.name]);
  for (const file of sources(join(ROOT, "src"))) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/\bt\(\s*("(?:[^"\\]|\\.)*")/g)) keys.add(JSON.parse(m[1]));
  }
  const tables: Record<string, string>[] = [
    ROLE_LABELS,
    STAGE_LABELS,
    STAGE_SHORT,
    TASK_LABELS,
    STAGE_FILTER_LABELS,
    STAGE_NAMES,
    LABEL_NAMES,
    PROBLEMS,
    REFUSALS,
  ];
  for (const table of tables) for (const k of Object.values(table)) keys.add(k);
  for (const k of Object.values(WORDS)) if (k) keys.add(k);
  keys.add(AUTH_DETAIL);
  const entry = readFileSync(join(ROOT, "src", "index.tsx"), "utf8");
  for (const m of entry.matchAll(/\b(?:title|label): "([^"]+)"/g)) keys.add(m[1]);
  for (const f of PREFERENCE_FIELDS) keys.add(f.label);
  return keys;
}

/** api.i18n over one locale file, plural forms picked by `count` as core
 *  does; it records every key asked for. */
function fakeI18n(language: string, messages: Record<string, Message>) {
  const asked = new Set<string>();
  const rules = new Intl.PluralRules(language);
  const t = (key: string, values?: Readonly<Record<string, string | number>>): string => {
    asked.add(key);
    const message = messages[key] ?? key;
    const count = values?.count;
    const text = typeof message === "string" ? message : typeof count === "number" ? (message[rules.select(count)] ?? message.other) : message.other;
    return text.replace(/\{(\w+)\}/g, (token, name: string) => (values?.[name] === undefined ? token : String(values[name])));
  };
  const i18n: SafelightAPI["i18n"] = {
    t,
    useT: () => t,
    language: () => language,
    useLanguage: () => language,
    onChange: () => () => {},
  };
  return { i18n, asked };
}

afterAll(() => nodeDataChannel.cleanup());
beforeAll(() => {
  if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
});

let shared: string;
const sessions: CollabSession[] = [];
beforeEach(() => {
  shared = mkdtempSync(join(tmpdir(), "studio-collab-i18n-"));
});
afterEach(async () => {
  cleanup();
  initI18n(null);
  await Promise.all(sessions.splice(0).map((s) => s.dispose()));
  rmSync(shared, { recursive: true, force: true });
});

function start(name: string) {
  const rig = portsRig(name, shared);
  rig.ports.meshTiming = { gatherMs: 1000, connectMs: 3000, helloEveryMs: 200 };
  rig.settings.set("realtime", { publicSignalling: false, turn: null });
  const session = new CollabSession(rig.ports);
  sessions.push(session);
  session.start();
  return { ...rig, session };
}

const FOLDER = { transport: "folder", folderToken: "shared", folderLabel: "Shared" } as const;

describe("Studio Collab in other languages", () => {
  it("declares the languages it ships, and needs the Safelight that reads them", () => {
    const files = readdirSync(LOCALES).map((f) => f.replace(/\.json$/, "")).sort();
    expect([...manifest.languages.available].sort()).toEqual(files);
    expect(manifest.minAppVersion).toBe("3.2.11");
  });

  it("translates every key it words, in every language, with the same placeholders", () => {
    const keys = [...wordedKeys()].sort();
    for (const code of manifest.languages.available.filter((c) => c !== "en")) {
      const table = locale(code);
      expect(keys.filter((k) => !(k in table)), `${code} is missing`).toEqual([]);
      expect(Object.keys(table).filter((k) => !keys.includes(k)), `${code} has unused`).toEqual([]);
      for (const k of keys) for (const form of forms(table[k])) expect(placeholders(form), `${code} ${k}`).toEqual(placeholders(k));
    }
  });

  it("gives English only the plural forms of keys it words", () => {
    const keys = wordedKeys();
    for (const [k, message] of Object.entries(locale("en"))) {
      expect(keys.has(k), k).toBe(true);
      expect(typeof message, k).toBe("object");
      for (const form of forms(message)) expect(placeholders(form), k).toEqual(placeholders(k));
    }
  });

  it("asks only for keys the locale files have, setting up a room and in it", async () => {
    const keys = wordedKeys();
    const { i18n, asked } = fakeI18n("de", locale("de"));
    initI18n(i18n);
    const ana = start("Ana");
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    fireEvent.click(screen.getByRole("button", { name: String(locale("de")["Join a room"]) }));
    fireEvent.click(screen.getByRole("button", { name: String(locale("de")["Relay"]) }));
    cleanup();
    await ana.session.createRoom(FOLDER);
    ana.where.now = { module: "library", developPhotoId: null, photoId: "1", selectedIds: ["1"] };
    ana.where.fire();
    render(<CollabPanel />);
    await screen.findByText(String(locale("de")["Nobody else has been heard from yet."]));
    expect([...asked].filter((k) => !keys.has(k))).toEqual([]);
  });

  it("shows the room in the language in use", async () => {
    const fr = locale("fr");
    initI18n(fakeI18n("fr", fr).i18n);
    const ana = start("Ana");
    initRuntime(React, fakeUi, ana.session, fakeHost);
    render(<CollabPanel />);
    expect(screen.getByRole("button", { name: String(fr["Create room"]) })).toBeTruthy();
    await ana.session.createRoom(FOLDER);
    await screen.findByText(String(fr["Nobody else has been heard from yet."]));
    expect(screen.getByRole("heading", { name: String(fr.Room) })).toBeTruthy();
    expect(screen.getByText("Dossier partagé : Shared")).toBeTruthy();
    expect(screen.queryByText("Shared folder: Shared")).toBeNull();
  });

  it("counts photos with the plural form of the language in use", () => {
    initI18n(fakeI18n("de", locale("de")).i18n);
    expect(caughtUpWords(["Ana"], 1)).toBe("Aufgeholt: 1 Foto wurde von Ana geändert, während Sie weg waren.");
    expect(caughtUpWords(["Ana", "Ben"], 3)).toBe("Aufgeholt: 3 Fotos wurden von Ana und Ben geändert, während Sie weg waren.");
  });
});
