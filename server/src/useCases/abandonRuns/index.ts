import type { TaskService } from "../../services/task";
import type { UpdateService } from "../../services/update";
import type { UseCaseContext } from "../shared/context";
import { closeRun } from "../shared/runs";

const NOTE = "The run stopped when the worklog service did, before the agent answered.";

/** Closes the runs a stopped service left open. */
export default class AbandonRunsUseCase {
   constructor(
      private readonly tasks: TaskService,
      private readonly updates: UpdateService,
      private readonly ctx: UseCaseContext,
   ) {}

   async execute(): Promise<string[]> {
      const services = { tasks: this.tasks, updates: this.updates, ctx: this.ctx };
      const open = this.tasks.list({}).filter((task) => task.activeRun !== null);
      for (const task of open) {
         closeRun(services, task.id, NOTE, {
            outcome: "interrupted",
            sessionId: null,
            durationMs: null,
            costUsd: null,
            refusedTools: [],
         });
      }
      return open.map((task) => task.id);
   }
}
