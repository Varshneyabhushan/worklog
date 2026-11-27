import { sourceKeyFromLinks, type Task } from "../../entities/task";
import type { AgentCatalog } from "../../integrations/AgentFolders";
import type { TaskService } from "../../services/task";
import { assertAgentExists } from "../shared/agents";
import type { UseCaseContext } from "../shared/context";
import { parseInput } from "../shared/parseInput";
import { InvalidCreateTaskInputError } from "./errors";
import { CreateTaskSchema } from "./schema";

export default class CreateTaskUseCase {
   constructor(
      private readonly tasks: TaskService,
      private readonly agents: AgentCatalog,
      private readonly ctx: UseCaseContext,
   ) {}

   async execute(input: unknown): Promise<Task> {
      const { id, status, by, sourceKey, ...fields } = parseInput(
         CreateTaskSchema,
         input,
         InvalidCreateTaskInputError,
      );
      assertAgentExists(this.agents, fields.assignee);
      const task = this.tasks.create(
         {
            ...fields,
            sourceKey: sourceKey === undefined ? sourceKeyFromLinks(fields.links) : sourceKey,
         },
         status,
         this.ctx.clock.now(),
         by,
         id ?? null,
      );
      this.ctx.changes.publish({ kind: "task", id: task.id });
      return task;
   }
}
