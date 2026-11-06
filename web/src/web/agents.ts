import { actorKey } from "../shared/actors";
import type { Agent, Task } from "../shared/types";

/** The description up to its examples, which Claude Code agent files often append. */
export function agentSummary(description: string): string {
   const cut = description.search(/\n\s*\n|Examples?:|<example>/);
   return (cut === -1 ? description : description.slice(0, cut)).trim();
}

export interface AgentWork {
   assigned: Task[];
   /** Tasks it answered last that wait in review for the user. */
   answered: Task[];
}

export function agentWork(agent: Agent, open: Task[]): AgentWork {
   const key = actorKey(agent);
   return {
      assigned: open.filter((task) => actorKey(task.assignee) === key),
      answered: open.filter(
         (task) =>
            task.isInReview &&
            task.lastRunAgent !== null &&
            actorKey(task.lastRunAgent) === key &&
            actorKey(task.assignee) !== key,
      ),
   };
}
