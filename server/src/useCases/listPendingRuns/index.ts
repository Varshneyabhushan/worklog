import type { TaskService } from "../../services/task";

/** Open tasks assigned to a Claude agent with no run going: each is waiting for one. */
export default class ListPendingRunsUseCase {
   constructor(private readonly tasks: TaskService) {}

   async execute(): Promise<string[]> {
      return this.tasks
         .list({ statuses: ["backlog", "picked", "in_review"] })
         .filter((task) => task.assignee.type === "claude" && task.activeRun === null)
         .map((task) => task.id);
   }
}
