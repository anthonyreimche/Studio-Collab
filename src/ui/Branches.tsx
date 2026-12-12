// Project-history branches in the panel: the branch this computer is on and
// the one the room follows, the branches teammates share (try one, merge one,
// stop sharing your own), sharing a branch of yours, and starting one. Where
// the history can't be written here (a read-only folder or open), the
// controls that would write it are off, with the reason on hover.

import type { SessionView } from "../app/session";
import { readOnlyWords } from "../git/errors";
import type { SharedBranch } from "../git/branches";
import { t, useT } from "../i18n";
import { React, session, ui } from "../rt";
import { pausedLine } from "./format";

function stateText(b: SharedBranch): string {
  if (b.mine) return b.merged ? t("yours, merged") : t("yours");
  const who = { name: b.ownerName };
  if (b.state === "asking") return t("{name}, asking…", who);
  if (b.state === "receiving") return t("{name}, receiving…", who);
  if (b.state === "failed") return t("{name}, couldn't get it", who);
  return b.merged ? t("{name}, merged", who) : b.ownerName;
}

/** The merge confirmation's question: into the branch this computer is on,
 *  and, while it follows the room, that the room gets what it changes. */
function mergeQuestion(s: SharedBranch, branch: string | null, paused: boolean): string {
  const names = { name: s.name, owner: s.ownerName, branch: branch ?? "" };
  if (paused)
    return branch ? t("Merge {name} from {owner} into {branch}?", names) : t("Merge {name} from {owner} into the branch you're on?", names);
  return branch
    ? t("Merge {name} from {owner} into {branch}? What it changes reaches the room as your changes.", names)
    : t("Merge {name} from {owner} into the branch you're on? What it changes reaches the room as your changes.", names);
}

export function BranchesSection({ view }: { view: SessionView }) {
  const { Button, List, ListRow, Row, Section, Select, Stack, Text, TextInput } = ui;
  const t = useT();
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
    <Section title={t("Branches")}>
      <Stack gap={6}>
        {!b.initialized ? (
          <Button
            size="sm"
            disabled={blocked}
            title={tip(t("Keep a history of this project's edits, which branches are made from and shared"))}
            onClick={() => void session.startHistory()}
          >
            {t("Start project history")}
          </Button>
        ) : (
          <>
            {b.trunkMissing ? (
              <Row gap={6}>
                <Text size="xs" tone="warning">
                  {t("The room's branch, {trunk}, isn't in this history any more.", { trunk: b.trunk })}
                </Text>
                {b.branch && (
                  <Button
                    size="sm"
                    disabled={busy}
                    title={t("Let the room follow {branch}; the room's changes are written over what it shows", { branch: b.branch })}
                    onClick={() => void session.followCurrentBranch()}
                  >
                    {t("Follow {branch}", { branch: b.branch })}
                  </Button>
                )}
              </Row>
            ) : paused ? (
              <Text size="xs" tone="secondary" title={paused.title}>
                {paused.text}
              </Text>
            ) : (
              <Text size="xs" tone="secondary">
                {t("On {branch}, the branch the room follows.", { branch: b.branch ?? b.trunk })}
              </Text>
            )}
            {b.paused && !b.trunkMissing && (
              <Row gap={6}>
                <Button size="sm" disabled={blocked} title={tip(t("Commit the look on this branch"))} onClick={() => void session.saveBranch("")}>
                  {t("Save")}
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={blocked || !b.trunk}
                  title={tip(t("Switch back to {trunk}; the room's changes are written over what this branch shows", { trunk: b.trunk }))}
                  onClick={() => void session.backToRoom()}
                >
                  {t("Back to the room")}
                </Button>
              </Row>
            )}
            {b.shared.length > 0 && (
              <List ariaLabel={t("Shared branches")}>
                {b.shared.map((s) => (
                  <ListRow
                    key={s.id}
                    label={s.name}
                    detail={s.unsaved > 0 ? t("{state}, unsaved changes", { state: stateText(s) }) : stateText(s)}
                    title={s.problem || (s.mine ? t("A branch you share") : t("Shared by {name}", { name: s.ownerName }))}
                    actions={
                      s.mine
                        ? s.unsaved > 0
                          ? [
                              {
                                label: t("Update {name}", { name: s.name }),
                                icon: t("Update"),
                                title: tip(
                                  t("{count} photos have changes teammates don't have yet: save them to the branch and share them", {
                                    count: s.unsaved,
                                  }),
                                ),
                                disabled: blocked,
                                onClick: () => void session.updateBranch(s.id, s.name),
                              },
                            ]
                          : []
                        : [
                            {
                              label: t("Try {name}", { name: s.name }),
                              icon: t("Try"),
                              title: tip(t("Open it on a branch of your own; sync with the room pauses until you go back")),
                              disabled: blocked,
                              onClick: () => void session.tryBranch(s.id),
                            },
                            ...(s.merged
                              ? []
                              : [
                                  {
                                    label: t("Merge {name}", { name: s.name }),
                                    icon: t("Merge"),
                                    title: tip(
                                      b.branch ? t("Merge it into {branch}", { branch: b.branch }) : t("Merge it into the branch you're on"),
                                    ),
                                    disabled: blocked,
                                    onClick: () =>
                                      void ui
                                        .confirmDialog({
                                          title: t("Merge branch"),
                                          message: mergeQuestion(s, b.branch, b.paused),
                                          confirmLabel: t("Merge"),
                                        })
                                        .then((yes) => (yes ? session.mergeBranch(s.id) : undefined)),
                                  },
                                ]),
                          ]
                    }
                    onRemove={s.mine ? () => void session.unshareBranch(s.id) : undefined}
                    removeLabel={t("Stop sharing {name}", { name: s.name })}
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
                    ariaLabel={t("Branch to share")}
                  />
                </div>
                <Button
                  size="sm"
                  disabled={busy || !picked}
                  title={t("Let the room fetch, try and merge this branch; changes not yet saved on it are saved first")}
                  onClick={() => void session.shareBranch(picked)}
                >
                  {t("Share")}
                </Button>
              </Row>
            )}
            <Row gap={4}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <TextInput value={fresh} onChange={setFresh} placeholder={t("New branch")} aria-label={t("New branch name")} />
              </div>
              <Button
                size="sm"
                disabled={blocked || !fresh.trim()}
                title={tip(t("Start a branch from here, to work on a look apart from the room"))}
                onClick={() => void session.newBranch(fresh).then((started) => started && setFresh(""))}
              >
                {t("Start")}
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
