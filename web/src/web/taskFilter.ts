import { actorKey } from "../shared/actors";
import type { Task, TaskStatus } from "../shared/types";
import type { TaskLayout } from "./router";

export interface TaskFilter {
   /** Ids the search found, or null when nothing is searched. */
   matched: Set<string> | null;
   tag: string;
   assignee: string;
   statuses: TaskStatus[];
}

export function filterTasks(tasks: Task[], filter: TaskFilter, useStatuses: boolean): Task[] {
   return tasks.filter(
      (task) =>
         (!useStatuses || filter.statuses.includes(task.status)) &&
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
