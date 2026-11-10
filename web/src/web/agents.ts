import { actorKey } from "../shared/actors";
import type { Agent, PlanItem, Task } from "../shared/types";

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

export interface MentionDraft {
   start: number;
   query: string;
}

/** The mention being typed just before the caret: the server's mention pattern, cut off mid-name. */
export function mentionAt(text: string, caret: number): MentionDraft | null {
   const match = /(?<![\w@./-])@((?:[a-z]+\/)?[\w.-]*)$/.exec(text.slice(0, caret));
   return match ? { start: match.index, query: match[1] } : null;
}

/** `name`, or `type/name` when another agent shares the name. */
export function mentionRef(agent: Agent, agents: Agent[]): string {
   const shared = agents.filter((other) => other.name === agent.name).length > 1;
   return shared ? `${agent.type}/${agent.name}` : agent.name;
}

/** Agents whose name starts with the query first, then those that only contain it. */
export function mentionMatches(agents: Agent[], query: string): Agent[] {
   const q = query.toLowerCase();
   const key = (agent: Agent) => `${agent.type}/${agent.name}`.toLowerCase();
   const starts = (agent: Agent) =>
      agent.name.toLowerCase().startsWith(q) || key(agent).startsWith(q);
   const hits = agents.filter((agent) => key(agent).includes(q));
   return [...hits.filter(starts), ...hits.filter((agent) => !starts(agent))];
}

export function completeMention(
   text: string,
   draft: MentionDraft,
   caret: number,
   ref: string,
): { text: string; caret: number } {
   const inserted = `@${ref} `;
   return {
      text: text.slice(0, draft.start) + inserted + text.slice(caret).replace(/^ /, ""),
      caret: draft.start + inserted.length,
   };
}

export function planProgress(plan: PlanItem[]): string | null {
   if (plan.length === 0) return null;
   const done = plan.filter((item) => item.status === "completed").length;
   return `plan ${done} of ${plan.length}`;
}
