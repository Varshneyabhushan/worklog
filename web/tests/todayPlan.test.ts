import { describe, expect, it } from "vitest";
import type { Task, Today, Update } from "../src/shared/types";
import { planToday, soFar } from "../src/web/todayPlan";

const task = (id: string, extra: Partial<Task> = {}) => ({ id, title: id, ...extra }) as Task;
const update = (taskId: string, body: string) =>
   ({ id: 1, taskId, body, by: { type: "user", name: "self" }, at: "", kind: "update" }) as Update;

const day = (extra: Partial<Today> = {}): Today => ({
   date: "2026-11-05",
   timeZone: "Asia/Kolkata",
   generatedAt: "",
   unsignedDays: [],
   schedule: [],
   forReview: [],
   picked: [],
   waiting: [],
   progress: { done: [], updates: [] },
   notes: [],
   backlogCount: 0,
   ...extra,
});

describe("todayPlan", () => {
   it("plans an empty day", () => {
      expect(planToday(day())).toEqual({ needsYou: [], workNow: [], waiting: [] });
      expect(soFar(day())).toEqual({ done: 0, updates: 0, entries: [] });
   });

   it("keeps the service's plan order", () => {
      const plan = planToday(
         day({
            forReview: [task("W-1")],
            picked: [
               { group: "b", tasks: [task("W-3"), task("W-2")] },
               { group: "a", tasks: [task("W-4")] },
            ],
            waiting: [task("W-5")],
         }),
      );
      expect(plan.needsYou.map((t) => t.id)).toEqual(["W-1"]);
      expect(plan.workNow.map((t) => t.id)).toEqual(["W-3", "W-2", "W-4"]);
      expect(plan.waiting.map((t) => t.id)).toEqual(["W-5"]);
   });

   it("marks done tasks in the summary", () => {
      const shipped = task("W-1");
      const quiet = task("W-2");
      const open = task("W-3");
      const summary = soFar(
         day({
            progress: {
               done: [shipped, quiet],
               updates: [
                  { task: open, updates: [update("W-3", "one"), update("W-3", "two")] },
                  { task: shipped, updates: [update("W-1", "shipped")] },
               ],
            },
         }),
      );
      expect(summary.done).toBe(2);
      expect(summary.updates).toBe(3);
      expect(
         summary.entries.map(({ task, done, updates }) => [task.id, done, updates.length]),
      ).toEqual([
         ["W-3", false, 2],
         ["W-1", true, 1],
         ["W-2", true, 0],
      ]);
   });
});
