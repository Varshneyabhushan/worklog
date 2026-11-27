import { describe, expect, it } from "vitest";
import { SELF, ROUTINE } from "../../src/entities/actor";
import { InvalidStatusTransitionError, TaskUndoError } from "../../src/entities/task";
import { openDatabase } from "../../src/persistence/sqlite/database";
import SqliteTaskRepository from "../../src/persistence/sqlite/tasks";
import {
   TaskNestingError,
   TaskNotFoundError,
   TaskNotReopenableError,
   TaskParentNotFoundError,
   TaskIdTakenError,
   TaskService,
   TaskSourceKeyTakenError,
   type NewTaskFields,
} from "../../src/services/task";

const AT = new Date("2026-11-03T04:30:00Z");

const fields = (overrides: Partial<NewTaskFields> = {}): NewTaskFields => ({
   title: "Review the UMG PR",
   description: "Check the secret handling.",
   priority: "normal",
   due: null,
   blockedOn: null,
   tags: [],
   parentId: null,
   links: [],
   assignee: SELF,
   sourceKey: null,
   importedFrom: null,
   ...overrides,
});

function service() {
   return new TaskService(new SqliteTaskRepository(openDatabase(":memory:")));
}

describe("TaskService", () => {
   it("numbers tasks W-1, W-2, …", () => {
      const tasks = service();
      expect(tasks.create(fields(), "backlog", AT, SELF).id).toBe("W-1");
      expect(tasks.create(fields(), "picked", AT, SELF).id).toBe("W-2");
   });

   it("takes the id of its Linear ticket, or of the ticket given, and W- numbers the rest", () => {
      const tasks = service();
      expect(tasks.create(fields({ sourceKey: "linear:FDE-560" }), "picked", AT, SELF).id).toBe(
         "FDE-560",
      );
      expect(tasks.create(fields(), "picked", AT, SELF, "FDE-561").id).toBe("FDE-561");
      expect(tasks.create(fields({ sourceKey: "gh:acme/app#3" }), "picked", AT, SELF).id).toBe(
         "W-1",
      );
   });

   it("falls back to a W- id when its ticket's id is taken, and refuses a given id that is", () => {
      const tasks = service();
      tasks.create(fields(), "picked", AT, SELF, "FDE-560");
      expect(tasks.create(fields({ sourceKey: "linear:FDE-560" }), "picked", AT, SELF).id).toBe(
         "W-1",
      );
      expect(() => tasks.create(fields(), "picked", AT, SELF, "FDE-560")).toThrow(TaskIdTakenError);
   });

   it("dates a wait given at creation from its own event", () => {
      const task = service().create(fields({ blockedOn: "OpenVPN access" }), "picked", AT, SELF);
      expect(task.waitingSince).toEqual(AT);
   });

   it("keeps source keys unique across all tasks, closed ones included", () => {
      const tasks = service();
      const first = tasks.create(fields({ sourceKey: "linear:ABC-1" }), "picked", AT, SELF);
      tasks.move(first.id, "done", AT, SELF);
      expect(() => tasks.create(fields({ sourceKey: "linear:ABC-1" }), "picked", AT, SELF)).toThrow(
         TaskSourceKeyTakenError,
      );
   });

   it("allows one level of sub-tasks only", () => {
      const tasks = service();
      const parent = tasks.create(fields(), "picked", AT, SELF);
      const child = tasks.create(fields({ parentId: parent.id }), "picked", AT, SELF);

      expect(() => tasks.create(fields({ parentId: child.id }), "picked", AT, SELF)).toThrow(
         TaskNestingError,
      );
      const other = tasks.create(fields(), "picked", AT, SELF);
      expect(() => tasks.edit(parent.id, { parentId: other.id }, AT, SELF)).toThrow(
         TaskNestingError,
      );
      expect(() => tasks.create(fields({ parentId: "W-99" }), "picked", AT, SELF)).toThrow(
         TaskParentNotFoundError,
      );
   });

   it("moves, reopens and refuses what the rules forbid", () => {
      const tasks = service();
      const task = tasks.create(fields(), "picked", AT, SELF);
      expect(() => tasks.reopen(task.id, "picked", AT, SELF)).toThrow(TaskNotReopenableError);
      tasks.move(task.id, "done", AT, SELF);
      expect(() => tasks.move(task.id, "in_review", AT, SELF)).toThrow(
         InvalidStatusTransitionError,
      );
      expect(tasks.reopen(task.id, "backlog", AT, ROUTINE).reopenCount).toBe(1);
      expect(() => tasks.get("W-99")).toThrow(TaskNotFoundError);
   });

   it("writes nothing when an edit changes nothing", () => {
      const tasks = service();
      const task = tasks.create(fields({ tags: ["pfg"] }), "picked", AT, SELF);
      expect(tasks.edit(task.id, { tags: ["pfg"] }, AT, SELF).events).toHaveLength(1);
   });

   it("undoes the latest change, then the one before", () => {
      const tasks = service();
      const task = tasks.create(fields(), "backlog", AT, SELF);
      tasks.move(task.id, "picked", AT, SELF);
      tasks.edit(task.id, { priority: "high" }, AT, SELF);

      expect(tasks.undo(task.id, null, AT, SELF).priority).toBe("normal");
      expect(tasks.undo(task.id, null, AT, SELF).status).toBe("backlog");
      expect(() => tasks.undo(task.id, null, AT, SELF)).toThrow(TaskUndoError);
   });
});
