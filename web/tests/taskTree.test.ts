import { describe, expect, it } from "vitest";
import type { Task } from "../src/shared/types";
import { asTree } from "../src/web/taskTree";

const task = (id: string, parentId: string | null = null): Task => ({ id, parentId }) as Task;

const shape = (tasks: Task[]) =>
   asTree(tasks).map(({ task, child, orphan }) => ({ id: task.id, child, orphan }));

describe("asTree", () => {
   it("puts children right after their parent", () => {
      expect(shape([task("C1", "P"), task("A"), task("P"), task("C2", "P")])).toEqual([
         { id: "A", child: false, orphan: false },
         { id: "P", child: false, orphan: false },
         { id: "C1", child: true, orphan: false },
         { id: "C2", child: true, orphan: false },
      ]);
   });

   it("keeps orphans on the left edge", () => {
      expect(shape([task("C", "X"), task("A")])).toEqual([
         { id: "C", child: false, orphan: true },
         { id: "A", child: false, orphan: false },
      ]);
   });

   it("leaves a flat list alone", () => {
      expect(shape([task("A"), task("B"), task("C")])).toEqual([
         { id: "A", child: false, orphan: false },
         { id: "B", child: false, orphan: false },
         { id: "C", child: false, orphan: false },
      ]);
   });

   it("never loses a task on odd data", () => {
      const ids = (tasks: Task[]) => asTree(tasks).map((item) => item.task.id);
      expect(ids([task("P"), task("C", "P"), task("G", "C")])).toEqual(["P", "C", "G"]);
      expect(ids([task("A", "B"), task("B", "A")])).toEqual(["A", "B"]);
      expect(ids([task("S", "S")])).toEqual(["S"]);
      expect(shape([task("G", "C"), task("C", "P"), task("P")])).toEqual([
         { id: "G", child: false, orphan: true },
         { id: "P", child: false, orphan: false },
         { id: "C", child: true, orphan: false },
      ]);
   });

   it("handles two parents", () => {
      expect(shape([task("P1"), task("P2"), task("C2", "P2"), task("C1", "P1")])).toEqual([
         { id: "P1", child: false, orphan: false },
         { id: "C1", child: true, orphan: false },
         { id: "P2", child: false, orphan: false },
         { id: "C2", child: true, orphan: false },
      ]);
   });
});
