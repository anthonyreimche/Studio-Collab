// Thumbnail badges (registerThumbnailBadge): a photo's stage past Shot, and
// the initials of whoever it is sent to. Each reads one string from the
// session, so a cell redraws only when its own badge changes. Each gives core
// a short form ("Ed", one initial), shown when the cell's badge row is too
// narrow for full labels; the tooltip names it whole.

import { useT } from "../i18n";
import { React, host, session } from "../rt";
import { initials } from "../app/session";
import type { ThumbnailBadgeProps } from "../safelight";
import type { Stage } from "../sync/catalog-sync";
import { STAGE_LABELS, STAGE_SHORT } from "./format";

function useBadge<T extends string>(photoId: string, pick: (photoId: string) => T): T {
  return React.useSyncExternalStore(session.subscribe, () => pick(photoId));
}

function stageOf(photoId: string): Stage | "" {
  const stage = session.getView().prefs.badgeStage ? session.stageBadge(photoId) : null;
  return stage && stage !== "shot" ? stage : "";
}

/** The name of whoever the photo is sent to: "you", or a teammate's. */
function assigneeName(photoId: string): string {
  return session.getView().prefs.badgeAssignee ? session.assigneeBadge(photoId) : "";
}

export function StageBadge({ photo }: ThumbnailBadgeProps) {
  const stage = useBadge(photo.id, stageOf);
  const t = useT();
  const { ThumbnailBadge } = host.components;
  if (!stage) return null;
  return (
    <ThumbnailBadge title={t("Stage: {stage}", { stage: t(STAGE_LABELS[stage]) })} short={t(STAGE_SHORT[stage])}>
      {t(STAGE_LABELS[stage])}
    </ThumbnailBadge>
  );
}

export function AssigneeBadge({ photo }: ThumbnailBadgeProps) {
  const name = useBadge(photo.id, assigneeName);
  // A photo sent to this member shows its own initials: redraw on a rename.
  const own = React.useSyncExternalStore(session.subscribe, () => (name === "you" ? session.getView().profile.name : ""));
  const t = useT();
  const { ThumbnailBadge } = host.components;
  if (!name) return null;
  const letters = initials(name === "you" ? own || t("You") : name);
  return (
    <ThumbnailBadge
      title={name === "you" ? t("Assigned to you") : t("Assigned to {name}", { name })}
      short={letters.length > 1 ? letters[0] : undefined}
    >
      {letters}
    </ThumbnailBadge>
  );
}
