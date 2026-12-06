// The Studio Collab panel: who you are, then either room setup or the room:
// its status, the people in it, the photo you are on (its stage, who it is
// sent to, its review notes), the activity feed, team collections, shared
// branches and the grid filter.

import { React, session, ui } from "../rt";
import { ROLES } from "../sync/payload";
import { STAGES, isStage, type Stage } from "../sync/catalog-sync";
import type { SessionView } from "../app/session";
import { Setup } from "./Setup";
import { ROLE_LABELS, STAGE_LABELS, TASK_LABELS, activity, ago, ahead, linkLabel, linkTitle } from "./format";
import { turnAddress } from "../settings";
import { TASKS, isTask, type Task } from "../sync/assign";
import { ActivitySection } from "./Activity";
import { BranchesSection } from "./Branches";
import { NotesSection } from "./Notes";

export function useSessionView(): SessionView {
  return React.useSyncExternalStore(session.subscribe, session.getView);
}

/** Re-render every few seconds, for "40 s ago". */
function useNow(every = 5000): number {
  const [now, setNow] = React.useState(Date.now());
  React.useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}

function Profile({ view }: { view: SessionView }) {
  const { Field, Row, Select, TextInput } = ui;
  const [name, setName] = React.useState(view.profile.name);
  React.useEffect(() => setName(view.profile.name), [view.profile.name]);
  return (
    <Row gap={8} align="flex-end">
      <div style={{ flex: 1, minWidth: 0 }}>
        <Field label="Your name">
          <TextInput
            value={name}
            onChange={setName}
            onBlur={() => session.setProfile({ ...view.profile, name: name.trim() })}
            placeholder="Shown to the team"
            aria-label="Your name"
          />
        </Field>
      </div>
      <div style={{ width: 110 }}>
        <Field label="Role">
          <Select
            value={view.profile.role}
            onChange={(v) => session.setProfile({ ...view.profile, role: ROLES.find((r) => r === v) ?? "" })}
            options={[{ value: "", label: "None" }, ...ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))]}
            ariaLabel="Your role"
          />
        </Field>
      </div>
    </Row>
  );
}

/** A folder path or a room id has no spaces to break at; it wraps anywhere
 *  rather than running past the card. The column flex box makes the kit's
 *  inline Text a block, so its lines keep their own line height instead of the
 *  body's taller one. */
const WRAP_ANYWHERE = { display: "flex", flexDirection: "column", overflowWrap: "anywhere", minWidth: 0 } as const;

function Status({ view, now }: { view: SessionView; now: number }) {
  const { Badge, Button, Card, Section, Stack, Text } = ui;
  const room = view.room;
  const engine = view.engine;
  if (!room) return null;
  const how =
    room.transport === "folder"
      ? `Shared folder: ${room.folderLabel || "chosen folder"}`
      : view.relayMode === "socket"
        ? "Relay, live connection."
        : "Relay, checked every few seconds.";
  const phase =
    view.phase === "running"
      ? engine?.phase === "live"
        ? "Connected"
        : engine?.phase === "offline"
          ? "Offline"
          : engine?.phase === "problem"
            ? "Problem"
            : "Connecting"
      : view.phase === "starting"
        ? "Starting"
        : view.phase === "problem"
          ? "Problem"
          : "Paused";
  const detail = view.phase === "problem" ? view.problem : engine?.phase === "live" ? "" : (engine?.detail ?? "");
  return (
    <Card>
      <Section title="Room" right={<Badge>{phase}</Badge>}>
        <Stack gap={6}>
          <div style={WRAP_ANYWHERE}>
            <Text
              size="xs"
              tone="secondary"
              title={room.transport === "folder" ? "It keeps the record; through it, changes take seconds to minutes." : undefined}
            >
              {how}
            </Text>
          </div>
          {detail && <Text size="xs" tone="danger">{detail}</Text>}
          {engine && engine.members.length > 0 && (
            <Text size="xs" tone="secondary">
              Connected directly to {engine.members.filter((m) => m.link === "direct").length} of {engine.members.length}{" "}
              {engine.members.length === 1 ? "teammate" : "teammates"}
            </Text>
          )}
          {view.phase === "other-project" && (
            <Stack gap={6}>
              <Text size="xs" tone="secondary">
                This room follows {room.project || "another project"}. Open it to sync, or let the room follow the
                project open now.
              </Text>
              <Button size="sm" onClick={() => void session.useOpenProject()}>
                Use this project
              </Button>
            </Stack>
          )}
          {view.phase === "no-project" && <Text size="xs" tone="secondary">Open the shoot's folder to sync.</Text>}
          {engine && engine.unsent > 0 && (
            <Text size="xs" tone="secondary">
              {engine.unsent} {engine.unsent === 1 ? "change" : "changes"} waiting to be sent
            </Text>
          )}
          {engine && engine.rejected > 0 && (
            <Text size="xs" tone="warning">
              {engine.rejected} {engine.rejected === 1 ? "entry" : "entries"} turned away: not sealed with this room's code
            </Text>
          )}
          {engine?.held.map((h) => (
            <Text key={h.by} size="xs" tone="warning">
              {h.name}'s clock runs {ahead(h.aheadMs)} ahead; their changes wait until it is set right.
            </Text>
          ))}
          {room.transport === "relay" && view.phase === "running" && view.relayMode === "poll" && view.socketAccess !== "unavailable" && (
            <LiveUpgrade relayUrl={room.relayUrl} access={view.socketAccess} />
          )}
          <Text size="xs" tone="muted">
            Last change from the team: {ago(lastChange(view), now)}
          </Text>
          {view.roomId && (
            <div style={WRAP_ANYWHERE}>
              <Text size="xs" tone="muted" mono selectable>
                Room id {halves(view.roomId)[0]}
                <wbr />
                {halves(view.roomId)[1]}
              </Text>
            </div>
          )}
        </Stack>
      </Section>
    </Card>
  );
}

/** An id split at its middle: given a break there, an id one character too
 *  wide for the card wraps in two even halves rather than leaving its last
 *  character alone on a line. */
function halves(id: string): [string, string] {
  const mid = Math.ceil(id.length / 2);
  return [id.slice(0, mid), id.slice(mid)];
}

function lastChange(view: SessionView): number | null {
  const times = (view.engine?.members ?? []).map((m) => m.lastChangeAt).filter((t): t is number => t !== null);
  return times.length ? Math.max(...times) : null;
}

function LiveUpgrade({ relayUrl, access }: { relayUrl: string; access: SessionView["socketAccess"] }) {
  const { Button, Text } = ui;
  if (access === "after-restart")
    return <Text size="xs" tone="secondary">Restart Safelight to switch to the live connection.</Text>;
  return (
    <Button size="sm" onClick={() => void session.allowLiveConnection(relayUrl)}>
      Use a live connection
    </Button>
  );
}

function Doing({ text }: { text: string }) {
  const { Text } = ui;
  return (
    <Text size="xs" tone="secondary" truncate title={text}>
      {text}
    </Text>
  );
}

function People({ view, now }: { view: SessionView; now: number }) {
  const { Section, Stack, Row, Text, tokens } = ui;
  const members = view.engine?.members ?? [];
  return (
    <Section title="People">
      {members.length === 0 ? (
        <Text size="xs" tone="muted">Nobody else has been heard from yet.</Text>
      ) : (
        <Stack gap={4}>
          {members.map((m) => (
            <Row key={m.id} gap={6} align="baseline">
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  flex: "none",
                  background: m.fresh ? tokens.labelGreen : tokens.textMuted,
                }}
              />
              <Text>{m.name}</Text>
              {m.role && <Text size="xs" tone="muted">{ROLE_LABELS[m.role]}</Text>}
              <div style={{ flex: 1, minWidth: 0 }}>
                <Doing
                  text={
                    m.fresh
                      ? m.photo
                        ? `${activity(m.module, m.editing, m.role)} ${session.photoNameFor(m.photo)}`
                        : activity(m.module, false, m.role)
                      : `seen ${ago(m.seenAt, now)}`
                  }
                />
              </div>
              <span style={{ flex: "none" }}>
                <Text size="xs" tone={m.link === "direct" ? "success" : "muted"} title={linkTitle(m)}>
                  {linkLabel(m)}
                </Text>
              </span>
            </Row>
          ))}
        </Stack>
      )}
    </Section>
  );
}

/** "Send to Ben for editing": the assignee and the stage on the selection. */
function SendTo({ view, ids }: { view: SessionView; ids: string[] }) {
  const { Button, Row, Select } = ui;
  const [to, setTo] = React.useState("");
  const [task, setTask] = React.useState<Task>("editing");
  const who = view.team.some((t) => t.id === to) ? to : "";
  return (
    <Row gap={4}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <Select
          value={who}
          onChange={setTo}
          options={[{ value: "", label: "Nobody" }, ...view.team.map((t) => ({ value: t.id, label: t.name }))]}
          ariaLabel="Send to"
        />
      </div>
      <div style={{ width: 92 }}>
        <Select
          value={task}
          onChange={(v) => isTask(v) && setTask(v)}
          options={TASKS.map((t) => ({ value: t, label: TASK_LABELS[t] }))}
          ariaLabel="For"
        />
      </div>
      <Button
        size="sm"
        disabled={ids.length === 0}
        title={who ? "Assign the selected photos and set their stage to match" : "Take the selected photos off everyone's list"}
        onClick={() => session.assign(ids, who, who ? task : null)}
      >
        Send
      </Button>
    </Row>
  );
}

function ThisPhoto({ view }: { view: SessionView }) {
  const { Button, Section, SegmentedControl, Stack, Text } = ui;
  const ids = view.here.selectedIds.length ? view.here.selectedIds : view.here.photoId ? [view.here.photoId] : [];
  const photoId = view.here.photoId;
  const info = photoId ? session.photoInfo(photoId) : null;
  if (!photoId || !info) return null;
  return (
    <Section title={ids.length > 1 ? `${ids.length} photos` : "This photo"}>
      <Stack gap={6}>
        <SegmentedControl
          size="sm"
          value={info.stage}
          onChange={(v) => {
            const stage: Stage | undefined = isStage(v) ? v : undefined;
            if (stage) session.setStage(ids, stage);
          }}
          options={STAGES.map((s) => ({ value: s, label: STAGE_LABELS[s] }))}
        />
        {info.assignee && <Text size="xs" tone="secondary">Assigned to {info.assigneeName}</Text>}
        <SendTo view={view} ids={ids} />
        {info.editedBy.length > 0 && (
          <Text size="xs" tone="warning">Being edited by {info.editedBy.join(", ")}</Text>
        )}
        {info.viewedBy.length > 0 && (
          <Text size="xs" tone="secondary">Also open for {info.viewedBy.join(", ")}</Text>
        )}
        {info.waitingEdit && (
          <Stack gap={4}>
            <Text size="xs" tone="secondary">{info.waitingEditBy} changed this photo's edit.</Text>
            <Button
              size="sm"
              title="Otherwise it is applied when you leave the photo"
              onClick={() => void session.applyWaitingEdit(photoId)}
            >
              Apply their edit
            </Button>
          </Stack>
        )}
        {info.tooBig && (
          <Text size="xs" tone="muted">Part of this edit is too big to share (over 200 KB) and stays here.</Text>
        )}
      </Stack>
    </Section>
  );
}

function Collections({ view }: { view: SessionView }) {
  const { Button, Row, Section, Stack, Text, TextInput } = ui;
  const [name, setName] = React.useState("");
  const [renaming, setRenaming] = React.useState<{ id: string; name: string } | null>(null);
  const ids = view.here.selectedIds.length ? view.here.selectedIds : view.here.photoId ? [view.here.photoId] : [];
  const info = view.here.photoId ? session.photoInfo(view.here.photoId) : null;
  const create = () => {
    if (session.createCollection(name)) setName("");
  };
  return (
    <Section title="Team collections">
      <Stack gap={4}>
        {view.collections.map((c) => {
          const shown = view.filter.collection === c.id;
          const holds = info?.collections.includes(c.id) ?? false;
          return renaming?.id === c.id ? (
            <TextInput
              key={c.id}
              value={renaming.name}
              autoFocus
              onChange={(v) => setRenaming({ id: c.id, name: v })}
              onBlur={() => {
                session.renameCollection(c.id, renaming.name);
                setRenaming(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") setRenaming(null);
              }}
              aria-label="Collection name"
            />
          ) : (
            <Row key={c.id} gap={4}>
              <div
                onDoubleClick={() => setRenaming({ id: c.id, name: c.name })}
                title="Double-click to rename"
                style={{ flex: 1, minWidth: 0 }}
              >
                <Text truncate>
                  {c.name} <Text tone="muted">{c.count}</Text>
                </Text>
              </div>
              <Button
                size="sm"
                variant="ghost"
                active={shown}
                title="Show only this collection in the grid"
                onClick={() => session.setFilter({ ...view.filter, collection: shown ? "" : c.id })}
              >
                Show
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={ids.length === 0}
                title={holds ? "Take the selected photos out" : "Add the selected photos"}
                onClick={() => session.setInCollection(ids, c.id, !holds)}
              >
                {holds ? "Remove" : "Add"}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                title="Delete this collection for everyone"
                onClick={() =>
                  void ui
                    .confirmDialog({
                      title: "Delete team collection",
                      message: `Delete “${c.name}” for everyone in the room? The photos stay where they are.`,
                      confirmLabel: "Delete",
                      variant: "danger",
                    })
                    .then((yes) => yes && session.deleteCollection(c.id))
                }
              >
                ✕
              </Button>
            </Row>
          );
        })}
        <Row gap={4}>
          <div style={{ flex: 1 }}>
            <TextInput
              value={name}
              onChange={setName}
              onKeyDown={(e) => {
                if (e.key === "Enter") create();
              }}
              placeholder="New collection"
              aria-label="New collection name"
            />
          </div>
          <Button size="sm" disabled={!name.trim()} onClick={create}>
            New
          </Button>
        </Row>
      </Stack>
    </Section>
  );
}

function Filter({ view }: { view: SessionView }) {
  const { Section, Select, Stack, Toggle } = ui;
  return (
    <Section title="Grid">
      <Stack gap={6}>
        <Select
          value={view.filter.stage}
          onChange={(v) => session.setFilter({ ...view.filter, stage: isStage(v) ? v : "" })}
          options={[{ value: "", label: "Every stage" }, ...STAGES.map((s) => ({ value: s, label: `Only ${STAGE_LABELS[s].toLowerCase()}` }))]}
          ariaLabel="Show photos at stage"
        />
        <Toggle
          checked={view.filter.assignedToMe}
          onChange={(on) => session.setFilter({ ...view.filter, assignedToMe: on })}
          label="Assigned to me"
        />
        <Toggle
          checked={view.filter.hideOthersEditing}
          onChange={(on) => session.setFilter({ ...view.filter, hideOthersEditing: on })}
          label="Hide photos others are editing"
        />
      </Stack>
    </Section>
  );
}

function Connections({ view }: { view: SessionView }) {
  const { Button, Field, Section, Stack, Text, TextInput, Toggle } = ui;
  const saved = view.realtime.turn;
  const [url, setUrl] = React.useState(saved?.url ?? "");
  const [username, setUsername] = React.useState(saved?.username ?? "");
  const [credential, setCredential] = React.useState(saved?.credential ?? "");
  const compaction = view.engine?.compaction ? (
    <Text size="xs" tone="warning" selectable>
      The room's record isn't being kept small: {view.engine.compaction}
    </Text>
  ) : null;
  if (!view.directAvailable)
    return (
      <Section title="Connections">
        <Stack gap={8}>
          <Text size="xs" tone="muted">Direct connections aren't available in this window.</Text>
          {compaction}
        </Stack>
      </Section>
    );
  const turnUrl = turnAddress(url);
  const changed = url !== (saved?.url ?? "") || username !== (saved?.username ?? "") || credential !== (saved?.credential ?? "");
  return (
    <Section title="Connections">
      <Stack gap={8}>
        {compaction}
        <Toggle
          checked={view.realtime.publicSignalling}
          onChange={(on) => session.setRealtime({ ...view.realtime, publicSignalling: on })}
          label={
            <span
              title={`Teammates connect directly, so changes arrive at once. To find each other they leave sealed notes on public Nostr relays and WebTorrent trackers, which see your IP address and a room tag that changes daily, never your photos or edits. Off, they find each other through ${view.room?.transport === "relay" ? "your relay" : "the shared folder, which is slower"}.`}
            >
              Find teammates over the internet
            </span>
          }
          ariaLabel="Find teammates over the internet"
        />
        <Field label="TURN server (optional)">
          <Stack gap={4}>
            <TextInput
              value={url}
              onChange={setUrl}
              placeholder="turns:turn.your-studio.com:5349"
              aria-label="TURN server"
              title="For networks that block direct connections, if your studio runs one: turn: or turns: address."
            />
            <TextInput value={username} onChange={setUsername} placeholder="User name" aria-label="TURN user name" />
            <TextInput value={credential} onChange={setCredential} type="password" placeholder="Password" aria-label="TURN password" />
            <Button
              size="sm"
              disabled={!changed || (url !== "" && !turnUrl)}
              onClick={() =>
                session.setRealtime({ ...view.realtime, turn: turnUrl ? { url: turnUrl, username, credential } : null })
              }
            >
              Save
            </Button>
          </Stack>
        </Field>
      </Stack>
    </Section>
  );
}

function RoomFooter({ autoStage }: { autoStage: boolean }) {
  const { Button, Row, Stack, Toggle } = ui;
  const [copied, setCopied] = React.useState(false);
  return (
    <Stack gap={8}>
      <Toggle checked={autoStage} onChange={(on) => session.setAutoStage(on)} label="Advance stages automatically" />
      <Row gap={6}>
        <Button
          size="sm"
          onClick={() =>
            void session.copyCode().then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            })
          }
        >
          {copied ? "Copied" : "Copy room code"}
        </Button>
        <Button
          size="sm"
          variant="danger"
          onClick={() =>
            void ui
              .confirmDialog({
                title: "Leave room",
                message:
                  "Stop syncing with this room on this computer? Your catalogue keeps everything it has. You can join again with the room code.",
                confirmLabel: "Leave",
              })
              .then((yes) => (yes ? session.leaveRoom() : undefined))
          }
        >
          Leave room
        </Button>
      </Row>
    </Stack>
  );
}

export function CollabPanel() {
  const { Stack, Text } = ui;
  const view = useSessionView();
  const now = useNow();
  if (!view.mainWindow)
    return (
      <div style={{ padding: 12 }}>
        <Text size="xs" tone="secondary">
          Studio Collab runs in the main window. What you change here reaches the room through it.
        </Text>
      </div>
    );
  return (
    <div style={{ padding: 12 }}>
      <Stack gap={14}>
        <Profile view={view} />
        {view.room ? (
          <>
            <Status view={view} now={now} />
            {view.phase === "running" && (
              <>
                <People view={view} now={now} />
                <ThisPhoto view={view} />
                <NotesSection view={view} now={now} />
                <ActivitySection now={now} />
                <Collections view={view} />
                <BranchesSection view={view} />
                <Filter view={view} />
                <Connections view={view} />
              </>
            )}
            <RoomFooter autoStage={session.autoStage()} />
          </>
        ) : (
          <Setup />
        )}
      </Stack>
    </div>
  );
}
