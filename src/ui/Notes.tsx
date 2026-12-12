// Review notes in the panel and on the photo. The panel lists the photo's
// notes as threads; Add note holds the Develop canvas with a tool whose next
// click on the image places the note there, then the text is written in the
// panel. The pins show over the photo in Develop through the click-through
// canvas overlay slot, numbered as the panel numbers them, the picked one lit.
// Points go through the canvas's own mapping (useDevelopOverlay, framePoint),
// so a pin stays on its part of the photo through zoom, pan, crop and
// straighten.

import type { PointerEvent } from "react";
import type { SessionView } from "../app/session";
import { useT } from "../i18n";
import { React, host, session, ui } from "../rt";
import type { CanvasTool, OverlayPoint } from "../safelight";
import type { ReviewNote } from "../sync/notes";
import { noteLine } from "./format";

function Pins({ notes, toScreen }: { notes: ReviewNote[]; toScreen: (u: number, v: number) => OverlayPoint }) {
  const { HandleDot } = host.develop;
  const { tokens } = ui;
  const view = session.getView();
  const draft = view.noteDraft;
  return (
    <svg width="100%" height="100%" style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}>
      {notes.map((note, i) => {
        const selected = note.id === view.selectedNote;
        if (note.done && !selected) return null;
        const at = toScreen(note.x, note.y);
        return (
          <g key={note.id} data-note-pin={note.id}>
            <HandleDot at={at} selected={selected} />
            <text
              x={at.x + 9}
              y={at.y - 7}
              fill={tokens.white}
              stroke={tokens.surface0}
              strokeWidth={3}
              paintOrder="stroke"
              style={{ font: `${tokens.textXs} ${tokens.fontMono}` }}
            >
              {i + 1}
            </text>
          </g>
        );
      })}
      {draft && draft.x >= 0 && <HandleDot at={toScreen(draft.x, draft.y)} hot />}
    </svg>
  );
}

function useNotesHere(): { photoId: string | null; notes: ReviewNote[]; view: SessionView } {
  const view = React.useSyncExternalStore(session.subscribe, session.getView);
  const photoId = view.phase === "running" ? view.here.developPhotoId : null;
  return { photoId, notes: photoId ? session.notesFor(photoId) : [], view };
}

/** The pins over the photo open in Develop; the pointer passes through. */
export function NotesOverlay() {
  const overlay = host.develop.useDevelopOverlay();
  const held = host.develop.useCanvasToolHeld();
  const { photoId, notes, view } = useNotesHere();
  if (held || !photoId || !view.prefs.notesOnPhoto || !overlay.toScreen) return null;
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
      <Pins notes={notes} toScreen={overlay.toScreen} />
    </div>
  );
}

/** While a note is being placed: the next press on the image places it. */
function PlaceNote() {
  const overlay = host.develop.useDevelopOverlay();
  const { photoId, notes } = useNotesHere();
  const t = useT();
  const root = React.useRef<HTMLDivElement | null>(null);
  const { toScreen, toImage } = overlay;
  if (!photoId || !toScreen || !toImage) return null;
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !root.current) return;
    const at = host.develop.framePoint(root.current, e.clientX, e.clientY);
    const uv = toImage(at.x, at.y);
    if (uv.x < 0 || uv.x > 1 || uv.y < 0 || uv.y > 1) return;
    e.preventDefault();
    e.stopPropagation();
    session.placeNote(uv.x, uv.y);
    host.develop.setCanvasTool(null);
  };
  return (
    <div ref={root} style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      <div
        data-note-surface=""
        title={t("Click where the note belongs")}
        style={{ position: "absolute", inset: 0, cursor: host.cursors.resolve("crosshair"), touchAction: "none" }}
        onPointerDown={onDown}
      />
      <Pins notes={notes} toScreen={toScreen} />
    </div>
  );
}

export const NOTE_TOOL: CanvasTool = {
  overlay: PlaceNote,
  zoomable: true,
  onEscape: () => session.cancelNote(),
};

/** The picked note's whole thread: its text, the replies, a reply field. */
function Thread({ note, n, photoId }: { note: ReviewNote; n: number; photoId: string }) {
  const { Button, Row, Stack, Text, TextInput, tokens } = ui;
  const t = useT();
  const [reply, setReply] = React.useState("");
  const send = () => {
    session.replyToNote(photoId, note.id, reply);
    setReply("");
  };
  return (
    <div style={{ padding: "2px 0 2px 8px", borderLeft: `2px solid ${tokens.accent}` }}>
      <Stack gap={4}>
        <Text selectable>{note.text}</Text>
        {note.replies.map((r) => (
          <Text key={r.id} size="xs" tone="secondary" selectable>
            {session.nameOf(r.by)}: {r.text}
          </Text>
        ))}
        <Row gap={4}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <TextInput
              value={reply}
              onChange={setReply}
              onKeyDown={(e) => {
                if (e.key === "Enter") send();
              }}
              placeholder={t("Reply")}
              aria-label={t("Reply to note {n}", { n })}
            />
          </div>
          <Button size="sm" disabled={!reply.trim()} onClick={send}>
            {t("Reply")}
          </Button>
        </Row>
      </Stack>
    </div>
  );
}

export function NotesSection({ view, now }: { view: SessionView; now: number }) {
  const { Button, List, ListRow, Row, Section, Stack, Text, TextInput } = ui;
  const held = host.develop.useCanvasToolHeld();
  const t = useT();
  const [text, setText] = React.useState("");
  const photoId = view.here.photoId;
  if (!photoId) return null;
  const notes = session.notesFor(photoId);
  const picked = notes.findIndex((note) => note.id === view.selectedNote);
  const draft = view.noteDraft?.photoId === photoId ? view.noteDraft : null;
  const inDevelop = view.here.developPhotoId === photoId;
  // Notes belong to one photo: with several selected outside Develop, none.
  const several = !inDevelop && view.here.selectedIds.length > 1;
  const placing = !!draft && draft.x < 0;
  const add = () => {
    session.startNote(photoId);
    host.develop.setCanvasTool(NOTE_TOOL);
  };
  const cancel = () => {
    session.cancelNote();
    if (held) host.develop.setCanvasTool(null);
    setText("");
  };
  const post = () => {
    session.postNote(text);
    setText("");
  };
  return (
    <Section
      title={t("Notes")}
      right={
        placing ? (
          <Button size="sm" variant="ghost" title={t("Click the photo where the note belongs")} onClick={cancel}>
            {t("Cancel")}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            disabled={!inDevelop || !!draft}
            title={
              inDevelop
                ? t("Pin a note to a point of the photo")
                : several
                  ? t("Notes are for one photo at a time: open one in Develop to pin a note to it")
                  : t("Open the photo in Develop to pin a note to it")
            }
            onClick={add}
          >
            {t("Add note")}
          </Button>
        )
      }
    >
      <Stack gap={6}>
        {draft && !placing && (
          <Row gap={4}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <TextInput
                value={text}
                autoFocus
                onChange={setText}
                onKeyDown={(e) => {
                  if (e.key === "Enter") post();
                  if (e.key === "Escape") cancel();
                }}
                placeholder={t("Note")}
                aria-label={t("Note")}
              />
            </div>
            <Button size="sm" disabled={!text.trim()} onClick={post}>
              {t("Post")}
            </Button>
            <Button size="sm" variant="ghost" onClick={cancel}>
              {t("Cancel")}
            </Button>
          </Row>
        )}
        {several && <Text size="xs" tone="muted">{t("Select one photo to see its notes.")}</Text>}
        {!several && notes.length === 0 && !draft && <Text size="xs" tone="muted">{t("No notes on this photo.")}</Text>}
        {!several && notes.length > 0 && (
          <List ariaLabel={t("Notes")} onBackgroundClick={() => picked >= 0 && session.selectNote(notes[picked].id)}>
            {notes.map((note, i) => (
              <ListRow
                key={note.id}
                label={`${i + 1}. ${note.text}`}
                detail={noteLine(note, (id) => session.nameOf(id), now).detail}
                title={noteLine(note, (id) => session.nameOf(id), now).title}
                selected={i === picked}
                dimmed={note.done}
                onClick={() => session.selectNote(note.id)}
                actions={[
                  {
                    label: note.done ? t("Reopen note {n}", { n: i + 1 }) : t("Resolve note {n}", { n: i + 1 }),
                    icon: note.done ? "↺" : "✓",
                    title: note.done ? t("Reopen") : t("Resolve"),
                    pressed: note.done,
                    onClick: () => session.resolveNote(photoId, note.id, !note.done),
                  },
                ]}
                onRemove={() =>
                  void ui
                    .confirmDialog({
                      title: t("Delete note"),
                      message: t("Delete this note and its replies for everyone in the room?"),
                      confirmLabel: t("Delete"),
                      variant: "danger",
                    })
                    .then((yes) => yes && session.deleteNote(photoId, note.id))
                }
                removeLabel={t("Delete note {n}", { n: i + 1 })}
              />
            ))}
          </List>
        )}
        {!several && picked >= 0 && <Thread key={notes[picked].id} note={notes[picked]} n={picked + 1} photoId={photoId} />}
      </Stack>
    </Section>
  );
}
