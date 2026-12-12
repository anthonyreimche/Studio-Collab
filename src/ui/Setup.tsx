// Making or joining a room: the code, and how the room is reached.

import { useT } from "../i18n";
import { relayAddress } from "../settings";
import { React, session, ui } from "../rt";
import type { SetupChoice } from "../app/session";

type Mode = "create" | "join";
type Way = "folder" | "relay";

export function Setup() {
  const { Button, Field, SegmentedControl, Stack, Text, TextInput } = ui;
  const t = useT();
  const [mode, setMode] = React.useState<Mode>("create");
  const [way, setWay] = React.useState<Way>("folder");
  const [code, setCode] = React.useState("");
  const [folder, setFolder] = React.useState<{ token: string; label: string } | null>(null);
  const [relay, setRelay] = React.useState("");
  const [relayAllowed, setRelayAllowed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState("");

  const relayUrl = relayAddress(relay);
  const choice: SetupChoice | null =
    way === "folder"
      ? folder && { transport: "folder", folderToken: folder.token, folderLabel: folder.label }
      : relayUrl && relayAllowed
        ? { transport: "relay", relayUrl }
        : null;

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setProblem("");
    try {
      await task();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = () =>
    run(async () => {
      if (!choice) return;
      if (mode === "create") await session.createRoom(choice);
      else await session.joinRoom(code, choice);
    });

  return (
    <Stack gap={10}>
      <SegmentedControl
        value={mode}
        onChange={(v) => setMode(v === "join" ? "join" : "create")}
        options={[
          { value: "create", label: t("Create a room") },
          { value: "join", label: t("Join a room") },
        ]}
      />
      {mode === "join" && (
        <Field label={t("Room code")}>
          <TextInput
            value={code}
            onChange={setCode}
            placeholder="slc1-…"
            aria-label={t("Room code")}
            title={t("Ask whoever made the room for its code.")}
          />
        </Field>
      )}
      <Field label={t("Shared through")}>
        <SegmentedControl
          value={way}
          onChange={(v) => setWay(v === "relay" ? "relay" : "folder")}
          options={[
            { value: "folder", label: t("Shared folder") },
            { value: "relay", label: t("Relay") },
          ]}
        />
      </Field>
      {way === "folder" ? (
        <Field label={t("Folder")}>
          <Button
            full
            title={t(
              "A folder Google Drive, OneDrive, Dropbox, Syncthing or your NAS keeps the same on every computer. Everyone picks their own copy of it. It keeps the room's record; teammates also connect directly, so changes usually arrive at once.",
            )}
            onClick={() => void run(async () => setFolder((await session.pickFolder()) ?? folder))}
          >
            {folder ? folder.label : t("Choose folder…")}
          </Button>
        </Field>
      ) : (
        <Field label={t("Relay address")}>
          <Stack gap={6}>
            <TextInput
              value={relay}
              onChange={(v) => {
                setRelay(v);
                setRelayAllowed(false);
              }}
              placeholder="https://relay.your-studio.com"
              aria-label={t("Relay address")}
              title={t("The relay your studio runs (see the extension's README). Changes arrive within a second or two.")}
            />
            <Button
              disabled={!relayUrl || busy}
              onClick={() =>
                void run(async () => {
                  if (relayUrl) setRelayAllowed(await session.allowRelay(relayUrl));
                })
              }
            >
              {relayAllowed ? t("Address allowed") : t("Allow address")}
            </Button>
            {relay && !relayUrl && (
              <Text size="xs" tone="danger">{t("The address must start with https://")}</Text>
            )}
          </Stack>
        </Field>
      )}
      <Button
        variant="primary"
        full
        disabled={!choice || busy || (mode === "join" && !code.trim())}
        title={t(
          "Everyone may open the same shoot folder. Each computer keeps its own catalogue and project history for it, so only the photos are shared and the room carries the team's changes. Safelight copies what the project's catalogue holds to this computer first.",
        )}
        onClick={() => void submit()}
      >
        {mode === "create" ? t("Create room") : t("Join room")}
      </Button>
      {problem && <Text tone="danger">{problem}</Text>}
    </Stack>
  );
}
