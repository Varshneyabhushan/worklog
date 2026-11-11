import type { Actor } from "../actor";
import type { UpdateKind } from "../update";
import { isReopen, type TaskStatus } from "./status";

export const TASK_FIELDS = [
   "title",
   "description",
   "priority",
   "due",
   "blockedOn",
   "tags",
   "parentId",
   "links",
   "assignee",
   "sourceKey",
] as const;
export type TaskField = (typeof TASK_FIELDS)[number];

export type UpdateEventData =
   | { kind: "update_added"; updateId: number }
   | { kind: "update_edited"; updateId: number; from: string; to: string }
   | { kind: "update_moved"; updateId: number; fromTaskId: string; toTaskId: string }
   | { kind: "update_kind_changed"; updateId: number; to: UpdateKind }
   | { kind: "update_deleted"; updateId: number };

export const RUN_OUTCOMES = ["answered", "failed", "interrupted", "cancelled"] as const;
export type RunOutcome = (typeof RUN_OUTCOMES)[number];

export interface RunFinish {
   outcome: RunOutcome;
   sessionId: string | null;
   durationMs: number | null;
   costUsd: number | null;
   refusedTools: string[];
   /** The comment that carries the agent's answer or the failure; a cancelled run posts none. */
   updateId: number | null;
   cancelledBy?: Actor | null;
   toolCalls?: number | null;
}

export type RunEventData =
   { kind: "run_started"; resumes: string | null } | ({ kind: "run_finished" } & RunFinish);

export type TaskEventData =
   | { kind: "created"; status: TaskStatus }
   | { kind: "status_changed"; from: TaskStatus; to: TaskStatus }
   | { kind: "field_changed"; field: TaskField; from: unknown; to: unknown }
   | UpdateEventData
   | RunEventData;

export interface TaskEventProps {
   /** Null until the repository saves the event. */
   id: number | null;
   at: Date;
   by: Actor;
   /** Set on an undo: the id of the event this one reverses. */
   reverts: number | null;
   data: TaskEventData;
}

export interface TaskEvent extends Readonly<TaskEventProps> {}
export class TaskEvent {
   constructor(props: TaskEventProps) {
      Object.assign(this, props);
   }

   get isReopen(): boolean {
      return this.data.kind === "status_changed" && isReopen(this.data.from, this.data.to);
   }

   /** The status this event leaves the task in, if it sets one. */
   get enters(): TaskStatus | null {
      if (this.data.kind === "created") return this.data.status;
      if (this.data.kind === "status_changed") return this.data.to;
      return null;
   }

   toJSON() {
      return { ...this, isReopen: this.isReopen };
   }
}
