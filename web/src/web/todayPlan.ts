import type { Task, Today, Update } from "../shared/types";

export interface TodayPlan {
   needsYou: Task[];
   workNow: Task[];
   waiting: Task[];
}

export interface SoFar {
   done: number;
   updates: number;
   entries: { task: Task; done: boolean; updates: Update[] }[];
}

export function planToday(today: Today): TodayPlan {
   return {
      needsYou: today.forReview,
      workNow: today.picked.flatMap((group) => group.tasks),
      waiting: today.waiting,
   };
}

export function soFar(today: Today): SoFar {
   const { done, updates } = today.progress;
   const doneIds = new Set(done.map((task) => task.id));
   const updated = new Set(updates.map(({ task }) => task.id));
   const entries = [
      ...updates.map(({ task, updates }) => ({ task, done: doneIds.has(task.id), updates })),
      ...done
         .filter((task) => !updated.has(task.id))
         .map((task) => ({ task, done: true, updates: [] as Update[] })),
   ];
   return {
      done: done.length,
      updates: updates.reduce((sum, entry) => sum + entry.updates.length, 0),
      entries,
   };
}
