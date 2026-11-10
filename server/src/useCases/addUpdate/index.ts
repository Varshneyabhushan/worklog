import { type Agent, SELF, sameActor } from "../../entities/actor";
import { type Update, mentionsIn } from "../../entities/update";
import type { AgentCatalog } from "../../integrations/AgentFolders";
import type { TaskService } from "../../services/task";
import type { UpdateService } from "../../services/update";
import type { UseCaseContext } from "../shared/context";
import { parseInput } from "../shared/parseInput";
import { AgentMentionConflictError, AgentMentionError, InvalidAddUpdateInputError } from "./errors";
import { AddUpdateSchema } from "./schema";

/** Posts an update or comment; one the user posts that mentions an agent hands the task to it. */
export default class AddUpdateUseCase {
   constructor(
      private readonly tasks: TaskService,
      private readonly updates: UpdateService,
      private readonly agents: AgentCatalog,
      private readonly ctx: UseCaseContext,
   ) {}

   async execute(input: unknown): Promise<Update> {
      const { taskId, body, by, kind } = parseInput(
         AddUpdateSchema,
         input,
         InvalidAddUpdateInputError,
      );
      const task = this.tasks.get(taskId);
      const agent = sameActor(by, SELF) ? this.mentioned(body) : null;
      if (agent && !task.isOpen) {
         throw new AgentMentionConflictError(`${taskId} is closed; reopen it before handing it on`);
      }
      if (agent && task.activeRun && sameActor(task.activeRun.by, agent)) {
         throw new AgentMentionConflictError(`${agent.name} is already working on ${taskId}`);
      }
      if (agent) task.assertNoRunGoing();

      const now = this.ctx.clock.now();
      // update first, history after: a crash between leaves an update missing only its history line
      const update = this.updates.add(taskId, body, by, now, kind);
      this.tasks.record(taskId, { kind: "update_added", updateId: update.id }, now, by);
      if (agent && !sameActor(task.assignee, agent)) {
         this.tasks.edit(taskId, { assignee: { type: agent.type, name: agent.name } }, now, SELF);
      }
      this.ctx.changes.publish({ kind: "update", id: String(update.id) });
      if (agent) this.ctx.changes.publish({ kind: "task", id: taskId });
      return update;
   }

   /** The one agent the body mentions, if any; an `@word` that names no agent is left alone. */
   private mentioned(body: string): Agent | null {
      const refs = mentionsIn(body);
      if (refs.length === 0) return null;
      const agents = this.agents.list();
      const found = new Map<string, Agent>();
      for (const ref of refs) {
         const matches = agents.filter((agent) =>
            ref.includes("/") ? `${agent.type}/${agent.name}` === ref : agent.name === ref,
         );
         if (matches.length > 1) {
            throw new AgentMentionError(
               `@${ref} names more than one agent; write ${matches.map((a) => `@${a.type}/${a.name}`).join(" or ")}`,
            );
         }
         if (matches.length === 1) found.set(`${matches[0].type}/${matches[0].name}`, matches[0]);
      }
      if (found.size > 1) {
         throw new AgentMentionError(
            `mention one agent at a time: ${[...found.keys()].map((key) => `@${key}`).join(", ")}`,
         );
      }
      return found.values().next().value ?? null;
   }
}
