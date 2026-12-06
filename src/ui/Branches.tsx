// Project-history branches in the panel: the branch this computer is on and
// the one the room follows, the branches teammates share (try one, merge one,
// stop sharing your own), sharing a branch of yours, and starting one. Where
// the history can't be written here (a read-only folder or open), the
// controls that would write it are off, with the reason on hover.

import type { SessionView } from "../app/session";
import { readOnlyWords } from "../git/errors";
import type { SharedBranch } from "../git/branches";
import { React, session, ui } from "../rt";
import { pausedLine } from "./format";

function stateText(b: SharedBranch): string {
  const who = b.mine ? "yours" : b.ownerName;
  if (b.state === "asking") return `${who}, asking…`;
  if (b.state === "receiving") return `${who}, receiving…`;
  if (b.state === "failed") return `${who}, couldn't get it`;
  return b.merged ? `${who}, merged` : who;
}

export function BranchesSection({ view }: { view: SessionView }) {
  const { Button, List, ListRow, Row, Section, Select, Stack, Text, TextInput } = ui;
  const [toShare, setToShare] = React.useState("");
  const [fresh, setFresh] = React.useState("");
  const b = view.branches;
  if (!b?.available) return null;
  const fetching = b.shared.some((s) => s.state === "asking" || s.state === "receiving");
  const busy = !!b.working || fetching;
  const readOnly = readOnlyWords(b.readOnly);
  const blocked = busy || !!readOnly;
  const tip = (title: string) => readOnly || title;
  const unshared = b.local.filter((l) => !l.shared && l.name !== b.trunk).map((l) => l.name);
  const picked = unshared.includes(toShare) ? toShare : (unshared[0] ?? "");
  const paused = b.paused ? pausedLine(b) : null;
  return (
    <Section title="Branches">
      <Stack gap={6}>
        {!b.initialized ? (
          <Button
            size="sm"
            disabled={blocked}
            title={tip("Keep a history of this project's edits, which branches are made from and shared")}
            onClick={() => void session.startHistory()}
          >
            Start project history
          </Button>
        ) : (
          <>
            {b.trunkMissing ? (
              <Row gap={6}>
                <Text size="xs" tone="warning">
                  The room's branch, {b.trunk}, isn't in this history any more.
                </Text>
                {b.branch && (
                  <Button
                    size="sm"
                    disabled={busy}
                    title={`Let the room follow ${b.branch}; the room's changes are written over what it shows`}
                    onClick={() => void session.followCurrentBranch()}
                  >
                    Follow {b.branch}
                  </Button>
                )}
              </Row>
            ) : paused ? (
              <Text size="xs" tone="secondary" title={paused.title}>
                {paused.text}
              </Text>
            ) : (
              <Text size="xs" tone="secondary">
                On {b.branch ?? b.trunk}, the branch the room follows.
              </Text>
            )}
            {b.paused && !b.trunkMissing && (
              <Row gap={6}>
                <Button size="sm" disabled={blocked} title={tip("Commit the look on this branch")} onClick={() => void session.saveBranch("")}>
                  Save
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={blocked || !b.trunk}
                  title={tip(`Switch back to ${b.trunk}; the room's changes are written over what this branch shows`)}
                  onClick={() => void session.backToRoom()}
                >
                  Back to the room
                </Button>
              </Row>
            )}
            {b.shared.length > 0 && (
              <List ariaLabel="Shared branches">
                {b.shared.map((s) => (
                  <ListRow
                    key={s.id}
                    label={s.name}
                    detail={s.unsaved > 0 ? `${stateText(s)}, unsaved changes` : stateText(s)}
                    title={s.problem || (s.mine ? "A branch you share" : `Shared by ${s.ownerName}`)}
                    actions={
                      s.mine
                        ? s.unsaved > 0
                          ? [
                              {
                                label: `Update ${s.name}`,
                                icon: "Update",
                                title: tip(
                                  `${s.unsaved} ${s.unsaved === 1 ? "photo has" : "photos have"} changes teammates don't have yet: save them to the branch and share them`,
                                ),
                                disabled: blocked,
                                onClick: () => void session.updateBranch(s.id, s.name),
                              },
                            ]
                          : []
                        : [
                            {
                              label: `Try ${s.name}`,
                              icon: "Try",
                              title: tip("Open it on a branch of your own; sync with the room pauses until you go back"),
                              disabled: blocked,
                              onClick: () => void session.tryBranch(s.id),
                            },
                            ...(s.merged
                              ? []
                              : [
                                  {
                                    label: `Merge ${s.name}`,
                                    icon: "Merge",
                                    title: tip(`Merge it into ${b.branch ?? "the branch you're on"}`),
                                    disabled: blocked,
                                    onClick: () =>
                                      void ui
                                        .confirmDialog({
                                          title: "Merge branch",
                                          message: `Merge ${s.name} from ${s.ownerName} into ${b.branch ?? "the branch you're on"}?${b.paused ? "" : " What it changes reaches the room as your changes."}`,
                                          confirmLabel: "Merge",
                                        })
                                        .then((yes) => (yes ? session.mergeBranch(s.id) : undefined)),
                                  },
                                ]),
                          ]
                    }
                    onRemove={s.mine ? () => void session.unshareBranch(s.id) : undefined}
                    removeLabel={`Stop sharing ${s.name}`}
                  />
                ))}
              </List>
            )}
            {unshared.length > 0 && (
              <Row gap={4}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Select
                    value={picked}
                    onChange={setToShare}
                    options={unshared.map((name) => ({ value: name, label: name }))}
                    ariaLabel="Branch to share"
                  />
                </div>
                <Button
                  size="sm"
                  disabled={busy || !picked}
                  title="Let the room fetch, try and merge this branch; changes not yet saved on it are saved first"
                  onClick={() => void session.shareBranch(picked)}
                >
                  Share
                </Button>
              </Row>
            )}
            <Row gap={4}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <TextInput value={fresh} onChange={setFresh} placeholder="New branch" aria-label="New branch name" />
              </div>
              <Button
                size="sm"
                disabled={blocked || !fresh.trim()}
                title={tip("Start a branch from here, to work on a look apart from the room")}
                onClick={() => void session.newBranch(fresh).then((started) => started && setFresh(""))}
              >
                Start
              </Button>
            </Row>
          </>
        )}
        {b.working && <Text size="xs" tone="secondary">{b.working}…</Text>}
        {(view.branchNote || b.problem) && (
          <Text size="xs" tone="secondary" selectable>
            {view.branchNote || b.problem}
          </Text>
        )}
      </Stack>
    </Section>
  );
}
