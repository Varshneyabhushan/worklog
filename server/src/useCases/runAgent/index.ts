import { type Actor, sameActor } from "../../entities/actor";
import type { Task } from "../../entities/task";
import {
   AgentRunCancelledError,
   type AgentEngine,
   type AgentReply,
} from "../../integrations/ClaudeCode";
import type LiveRuns from "../../integrations/LiveRuns";
import type { TaskService } from "../../services/task";
import type { UpdateService } from "../../services/update";
import type { UseCaseContext } from "../shared/context";
import { parseInput } from "../shared/parseInput";
import { cancelledText, closeRun } from "../shared/runs";
import { InvalidRunAgentInputError, TaskNotRunnableError } from "./errors";
import { replyPrompt, runPrompt } from "./prompt";
import { RunAgentSchema } from "./schema";

/**
 * One turn of the task's agent, continuing its earlier session on the task if it has one: its
 * final message becomes its comment, and the task comes back.
 */
export default class RunAgentUseCase {
   constructor(
      private readonly tasks: TaskService,
      private readonly updates: UpdateService,
      private readonly claude: AgentEngine,
      private readonly live: LiveRuns,
      private readonly ctx: UseCaseContext,
   ) {}

   async execute(input: unknown): Promise<Task> {
      const { id } = parseInput(RunAgentSchema, input, InvalidRunAgentInputError);
      const task = this.tasks.get(id);
      const agent = task.assignee;
      if (agent.type !== "claude") {
         throw new TaskNotRunnableError(`${id} is not assigned to a Claude agent`);
      }

      const history = this.updates.listByTask(id);
      const session = task.lastSession(agent);
      const prompt = session
         ? replyPrompt(
              task,
              history.filter((u) => u.at >= session.startedAt && !sameActor(u.by, agent)),
              this.ctx.timeZone,
           )
         : runPrompt(task, history, this.ctx.timeZone);
      const resume = session?.sessionId ?? null;
      const now = this.ctx.clock.now();
      this.tasks.startRun(id, now, agent, resume);
      const signal = this.live.start(id, agent, now);
      this.ctx.changes.publish({ kind: "task", id });
      try {
         return await this.turn(id, agent, prompt, resume, signal);
      } finally {
         this.live.settle(id);
      }
   }

   private async turn(
      id: string,
      agent: Actor,
      prompt: string,
      resume: string | null,
      signal: AbortSignal,
   ): Promise<Task> {
      let reply: AgentReply | null = null;
      let cancelled: AgentRunCancelledError | null = null;
      let failure: string | null = null;
      try {
         reply = await this.claude.run({
            agent: agent.name,
            taskId: id,
            prompt,
            resume,
            onProgress: (progress) => this.live.apply(id, progress, this.ctx.clock.now()),
            signal,
         });
         failure = reply.error ?? (reply.answer.trim() === "" ? "the agent gave no answer" : null);
      } catch (err) {
         if (err instanceof AgentRunCancelledError) cancelled = err;
         else failure = err instanceof Error ? err.message : String(err);
      } finally {
         this.live.end(id);
      }

      const services = { tasks: this.tasks, updates: this.updates, ctx: this.ctx };
      if (cancelled) {
         return closeRun(services, id, cancelledText(cancelled.toolCalls), {
            sessionId: cancelled.sessionId,
            durationMs: cancelled.durationMs,
            costUsd: null,
            refusedTools: [],
            outcome: "cancelled",
            cancelledBy: this.live.cancelledBy(id),
         });
      }

      const finish = {
         sessionId: reply?.sessionId ?? null,
         durationMs: reply?.durationMs ?? null,
         costUsd: reply?.costUsd ?? null,
         refusedTools: reply?.refusedTools ?? [],
      };
      if (failure !== null) {
         const text = `The run failed: ${failure}`;
         return closeRun(services, id, text, { ...finish, outcome: "failed" });
      }
      return closeRun(services, id, reply!.answer.trim(), {
         ...finish,
         outcome: "answered",
      });
   }
}
