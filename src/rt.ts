// Runtime bindings. JSX in every module compiles (classic transform) to
// React.createElement, resolved against the `React` exported here: the
// instance Safelight passes to activate(). The bundle never imports React
// itself: Safelight loads it without an import map, and a second React would
// break hooks. The panel reaches the UI kit and the session through here too,
// and the review-note overlay and thumbnail badges core's Develop canvas and
// badge seams.

import type { CollabSession } from "./app/session";
import type { SafelightAPI } from "./safelight";

export type Kit = Pick<
  SafelightAPI["ui"],
  | "Badge"
  | "Button"
  | "Card"
  | "ColourMark"
  | "Field"
  | "List"
  | "ListRow"
  | "Row"
  | "Section"
  | "SegmentedControl"
  | "Select"
  | "Stack"
  | "Text"
  | "TextInput"
  | "Toggle"
  | "confirmDialog"
  | "tokens"
>;

/** The parts of the API the overlay and the badges draw with. */
export interface Host {
  develop: Pick<SafelightAPI["develop"], "useDevelopOverlay" | "framePoint" | "HandleDot" | "setCanvasTool" | "useCanvasToolHeld">;
  components: Pick<SafelightAPI["components"], "ThumbnailBadge">;
  cursors: Pick<SafelightAPI["cursors"], "resolve">;
}

export let React!: SafelightAPI["react"];
export let ui!: Kit;
export let session!: CollabSession;
export let host!: Host;

export function initRuntime(react: SafelightAPI["react"], kit: Kit, current: CollabSession, api: Host): void {
  React = react;
  ui = kit;
  session = current;
  host = api;
}
