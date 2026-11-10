import { SELF } from "../../entities/actor";
import type { Task } from "../../entities/task";
import type { TaskService } from "../../services/task";
import type { UpdateService } from "../../services/update";
import type { UseCaseContext } from "../shared/context";
import { parseInput } from "../shared/parseInput";
import {
   InvalidDecideReviewInputError,
   NoAgentToReplyToError,
   TaskNotInReviewError,
} from "./errors";
import { DecideReviewSchema } from "./schema";

/** The user's call on a task in review. Exposed only to the UI, never as a model-visible tool. */
export default class DecideReviewUseCase {
   constructor(
      private readonly tasks: TaskService,
      private readonly updates: UpdateService,
      private readonly ctx: UseCaseContext,
   ) {}

   async execute(input: unknown): Promise<Task> {
      const { id, decision, comment } = parseInput(
         DecideReviewSchema,
         input,
         InvalidDecideReviewInputError,
      );
      if (decision === "reply" && (comment ?? "").trim() === "") {
         throw new InvalidDecideReviewInputError("a reply needs a comment");
      }
      const current = this.tasks.get(id);
      if (!current.isInReview) throw new TaskNotInReviewError(id);
      const agent = decision === "reply" ? current.lastRunAgent : null;
      if (decision === "reply" && agent === null) throw new NoAgentToReplyToError(id);
      if (decision === "reply") current.assertNoRunGoing();

      const now = this.ctx.clock.now();
      if (comment !== undefined && comment.trim() !== "") {
         const kind = decision === "reply" ? "comment" : "update";
         const update = this.updates.add(id, comment, SELF, now, kind);
         this.tasks.record(id, { kind: "update_added", updateId: update.id }, now, SELF);
      }
      let task = this.tasks.move(id, decision === "done" ? "done" : "picked", now, SELF);
      if (agent !== null) task = this.tasks.edit(id, { assignee: agent }, now, SELF);
      this.ctx.changes.publish({ kind: "task", id });
      return task;
   }
}
