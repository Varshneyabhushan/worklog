import { TaskRunConflictError, type Task } from "../../entities/task";
import type LiveRuns from "../../integrations/LiveRuns";
import type { TaskService } from "../../services/task";
import type { UpdateService } from "../../services/update";
import type { UseCaseContext } from "../shared/context";
import { parseInput } from "../shared/parseInput";
import { cancelledText, closeRun, runFooter } from "../shared/runs";
import { InvalidCancelRunInputError } from "./errors";
import { CancelRunSchema } from "./schema";

/** Stops the agent working on a task; resolves once its run is closed. */
export default class CancelRunUseCase {
   constructor(
      private readonly tasks: TaskService,
      private readonly updates: UpdateService,
      private readonly live: LiveRuns,
      private readonly ctx: UseCaseContext,
   ) {}

   async execute(input: unknown): Promise<Task> {
      const { id, by } = parseInput(CancelRunSchema, input, InvalidCancelRunInputError);
      const run = this.tasks.get(id).activeRun;
      if (!run) throw new TaskRunConflictError(`${id} has no run going`);

      const closing = this.live.cancel(id, by);
      if (closing) {
         await closing;
         return this.tasks.get(id);
      }
      // a run this process never started: nothing to stop, only the record to close
      const footer = runFooter({
         agent: run.by,
         durationMs: null,
         costUsd: null,
         sessionId: null,
         refusedTools: [],
      });
      const services = { tasks: this.tasks, updates: this.updates, ctx: this.ctx };
      return closeRun(services, id, cancelledText(null), footer, {
         outcome: "cancelled",
         sessionId: null,
         durationMs: null,
         cancelledBy: by,
      });
   }
}
