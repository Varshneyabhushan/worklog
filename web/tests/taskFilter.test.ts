import { afterEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../src/shared/types";
import { filterTasks, readLayout, type TaskFilter } from "../src/web/taskFilter";

const task = (id: string, fields: Partial<Task> = {}): Task =>
   ({
      id,
      status: "backlog",
      tags: [],
      assignee: { type: "user", name: "self" },
      ...fields,
   }) as Task;

const none: TaskFilter = { matched: null, tag: "", assignee: "", statuses: [] };
const ids = (tasks: Task[]) => tasks.map((t) => t.id);

describe("filterTasks", () => {
   const tasks = [
      task("W-1", { tags: ["infra"] }),
      task("W-2", { assignee: { type: "claude", name: "reviewer" } }),
      task("W-3", { tags: ["infra"], assignee: { type: "claude", name: "reviewer" } }),
   ];

   it("filters by tag, assignee and search", () => {
      expect(ids(filterTasks(tasks, none, false))).toEqual(["W-1", "W-2", "W-3"]);
      expect(ids(filterTasks(tasks, { ...none, tag: "infra" }, false))).toEqual(["W-1", "W-3"]);
      expect(ids(filterTasks(tasks, { ...none, assignee: "claude/reviewer" }, false))).toEqual([
         "W-2",
         "W-3",
      ]);
      expect(ids(filterTasks(tasks, { ...none, matched: new Set(["W-2"]) }, false))).toEqual([
         "W-2",
      ]);
   });

   it("treats a waiting task as Waiting, not Picked", () => {
      const waiting = task("W-4", { status: "picked", isWaiting: true });
      expect(filterTasks([waiting], { ...none, statuses: ["picked"] }, true)).toEqual([]);
      expect(ids(filterTasks([waiting], { ...none, statuses: ["waiting"] }, true))).toEqual([
         "W-4",
      ]);
   });

   it("ignores statuses on the board", () => {
      const filter = { ...none, statuses: ["done" as const] };
      expect(ids(filterTasks(tasks, filter, false))).toEqual(["W-1", "W-2", "W-3"]);
      expect(filterTasks(tasks, filter, true)).toEqual([]);
   });
});

describe("readLayout", () => {
   afterEach(() => vi.unstubAllGlobals());

   it("falls back to board", () => {
      vi.stubGlobal("localStorage", {
         getItem: () => {
            throw new Error("denied");
         },
      });
      expect(readLayout()).toBe("board");
      vi.stubGlobal("localStorage", { getItem: () => "weird" });
      expect(readLayout()).toBe("board");
      vi.stubGlobal("localStorage", { getItem: () => "list" });
      expect(readLayout()).toBe("list");
   });
});
