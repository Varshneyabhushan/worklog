import { type Actor, SELF } from "../../entities/actor";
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
   footer: string,
   finish: Omit<RunFinish, "updateId">,
): Task {
   const now = ctx.clock.now();
   const agent = tasks.get(id).activeRun!.by;
   const room = MAX_UPDATE_BODY - footer.length;
   const body = (text.length <= room ? text : text.slice(0, room - CUT.length) + CUT) + footer;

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

export interface RunSummary {
   agent: Actor;
   durationMs: number | null;
   costUsd: number | null;
   sessionId: string | null;
   refusedTools: string[];
}

export function runFooter({ agent, durationMs, costUsd, sessionId, refusedTools }: RunSummary) {
   const facts = [`${agent.type}/${agent.name}`];
   if (durationMs !== null) facts.push(duration(durationMs));
   if (costUsd !== null) facts.push(`$${costUsd.toFixed(2)}`);
   const lines = ["", "---", facts.join(" · ")];
   if (sessionId !== null) lines.push(`Session ${sessionId}: claude --resume ${sessionId}`);
   if (refusedTools.length > 0) lines.push(`Refused without asking: ${refusedTools.join(", ")}`);
   return lines.join("\n\n");
}

export function cancelledText(toolCalls: number | null): string {
   if (toolCalls === null) return "Run cancelled.";
   return `Run cancelled after ${toolCalls} tool call${toolCalls === 1 ? "" : "s"}.`;
}

function duration(ms: number): string {
   const seconds = Math.round(ms / 1000);
   return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}
