// Who a photo is sent to, and for what. "Send to Ben for editing" sets the
// photo's assignee to Ben's member id and moves a photo not yet that far on to
// the stage before the work ("culled", ready to edit), so the stage moves on by
// itself once he has done it. A photo already there or past it keeps its
// stage: sending never undoes work. The assignee is a field of the photo
// ("assignee", "" for nobody), synced like the rest.

import { stageRank, type Stage } from "./catalog-sync";
import type { Change, FieldValue } from "./state";

export const TASKS = ["culling", "editing", "export"] as const;
export type Task = (typeof TASKS)[number];

/** The stage a photo waits at while it is sent for a task. */
export const STAGE_FOR: Record<Task, Stage> = { culling: "shot", editing: "culled", export: "edited" };

export const isTask = (v: unknown): v is Task => TASKS.some((t) => t === v);

const MEMBER = /^[0-9a-f]{16}$/;

/** The changes that send the photo `key` names to `memberId` ("" for
 *  nobody), for `task` where there is one. A photo at the task's stage or past
 *  it (`stage`) stays there without a change. */
export function assignChanges(key: string, memberId: string, task: Task | null, stage: Stage = "shot"): Change[] {
  const changes: Change[] = [[key, "assignee", memberId]];
  if (task && stageRank(stage) < stageRank(STAGE_FOR[task])) changes.push([key, "stage", STAGE_FOR[task]]);
  return changes;
}

/** The member id an assignee field holds, or "" for nobody. */
export const readAssignee = (value: FieldValue | undefined): string =>
  typeof value === "string" && MEMBER.test(value) ? value : "";
