import { SELF } from "../../entities/actor";
import type { RunFinish, Task } from "../../entities/task";
import { MAX_UPDATE_BODY } from "../../entities/update/validation";
import type { TaskService } from "../../services/task";
import type { UpdateService } from "../../services/update";
import type { UseCaseContext } from "./context";

export interface RunServices {
   tasks: TaskService;
   updates: UpdateService;
   ctx: UseCaseContext;
}

const CUT = "\n\n[…cut to fit; the whole answer is in the session]";

/**
 * Posts what a run leaves, if anything, as its agent's comment, closes the run and hands the task
 * back to the user, sending it to review when the agent answered.
 */
export function closeRun(
   { tasks, updates, ctx }: RunServices,
   id: string,
   text: string | null,
   finish: Omit<RunFinish, "updateId">,
): Task {
   const now = ctx.clock.now();
   const agent = tasks.get(id).activeRun!.by;
   let updateId: number | null = null;
   if (text !== null) {
      const body =
         text.length <= MAX_UPDATE_BODY ? text : text.slice(0, MAX_UPDATE_BODY - CUT.length) + CUT;
      updateId = updates.add(id, body, agent, now, "comment").id;
      tasks.record(id, { kind: "update_added", updateId }, now, agent);
   }
   let task = tasks.finishRun(id, { ...finish, updateId }, now);
   if (finish.outcome === "answered" && task.canMoveTo("in_review")) {
      task = tasks.move(id, "in_review", now, agent);
   }
   task = tasks.edit(id, { assignee: SELF }, now, agent);
   ctx.changes.publish({ kind: "task", id });
   return task;
}
