// One line under the Library toolbar: who else is working now and on what.

import { useT } from "../i18n";
import { React, session, ui } from "../rt";
import { doing } from "./format";
import { useSessionView } from "./CollabPanel";

export function PresenceBar() {
  const { ColourMark, Text, tokens } = ui;
  // doing() words each line: redraw when the language changes.
  useT();
  const view = useSessionView();
  const here = (view.engine?.members ?? []).filter((m) => m.fresh);
  if (view.phase !== "running" || here.length === 0) return null;
  return (
    <div
      style={{
        display: "flex",
        gap: 14,
        padding: "3px 10px",
        borderBottom: `1px solid ${tokens.borderSubtle}`,
        overflow: "hidden",
        whiteSpace: "nowrap",
      }}
    >
      {here.map((m) => (
        <span key={m.id} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <ColourMark colour={m.editing ? tokens.labelYellow : tokens.labelGreen} filled={m.editing} />
          <Text>{m.name}</Text>
          {m.photo && (
            <Text tone="secondary">
              {doing(m.module, m.editing, m.role, session.photoNameFor(m.photo))}
            </Text>
          )}
        </span>
      ))}
    </div>
  );
}
