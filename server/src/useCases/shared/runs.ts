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
 * Posts what a run leaves as its agent's comment, closes the run and hands the task back to the
 * user, sending it to review when the agent answered.
 */
export function closeRun(
   { tasks, updates, ctx }: RunServices,
   id: string,
   text: string,
   finish: Omit<RunFinish, "updateId">,
): Task {
   const now = ctx.clock.now();
   const agent = tasks.get(id).activeRun!.by;
   const body =
      text.length <= MAX_UPDATE_BODY ? text : text.slice(0, MAX_UPDATE_BODY - CUT.length) + CUT;

   const update = updates.add(id, body, agent, now, "comment");
   tasks.record(id, { kind: "update_added", updateId: update.id }, now, agent);
   let task = tasks.finishRun(id, { ...finish, updateId: update.id }, now);
   if (finish.outcome === "answered" && task.canMoveTo("in_review")) {
      task = tasks.move(id, "in_review", now, agent);
   }
   task = tasks.edit(id, { assignee: SELF }, now, agent);
   ctx.changes.publish({ kind: "task", id });
   return task;
}

export function cancelledText(toolCalls: number | null): string {
   if (toolCalls === null) return "Run cancelled.";
   return `Run cancelled after ${toolCalls} tool call${toolCalls === 1 ? "" : "s"}.`;
}
