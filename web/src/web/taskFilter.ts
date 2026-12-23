import { actorKey } from "../shared/actors";
import { STATUS_LABELS } from "../shared/format";
import type { Task, TaskStatus } from "../shared/types";
import type { TaskLayout } from "./router";

/** The board's columns as statuses: a waiting task shows as Waiting, not Picked. */
export type ListStatus = TaskStatus | "waiting";

export const LIST_STATUSES: ListStatus[] = [
   "backlog",
   "picked",
   "waiting",
   "in_review",
   "done",
   "dropped",
];

export const LIST_STATUS_LABELS: Record<ListStatus, string> = {
   ...STATUS_LABELS,
   waiting: "Waiting",
};

export function listStatus(task: Task): ListStatus {
   return task.isWaiting ? "waiting" : task.status;
}

export interface TaskFilter {
   /** Ids the search found, or null when nothing is searched. */
   matched: Set<string> | null;
   tag: string;
   assignee: string;
   statuses: ListStatus[];
}

export function filterTasks(tasks: Task[], filter: TaskFilter, useStatuses: boolean): Task[] {
   return tasks.filter(
      (task) =>
         (!useStatuses || filter.statuses.includes(listStatus(task))) &&
         (filter.tag === "" || task.tags.includes(filter.tag)) &&
         (filter.assignee === "" || actorKey(task.assignee) === filter.assignee) &&
         (filter.matched === null || filter.matched.has(task.id)),
   );
}

const LAYOUT_KEY = "worklog.tasksLayout";

export function readLayout(): TaskLayout {
   try {
      return localStorage.getItem(LAYOUT_KEY) === "list" ? "list" : "board";
   } catch {
      return "board";
   }
}

export function saveLayout(layout: TaskLayout): void {
   try {
      localStorage.setItem(LAYOUT_KEY, layout);
   } catch {}
}
