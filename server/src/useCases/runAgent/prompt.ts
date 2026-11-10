import type { Actor } from "../../entities/actor";
import type { Task } from "../../entities/task";
import type { Update } from "../../entities/update";
import { localDateOf, localTimeOf } from "../../utils/dates";

const ANSWER = [
   "Your final message is posted on this task as your comment, exactly as you write it, and the task goes to the user for review.",
   "Make it your complete answer, standing on its own: what you found, the evidence, and what you recommend next. If you need something from the user, end with the question; their reply comes back to you in this session.",
   "The worklog is connected read-only as worklog-read, for other tasks and days; do not try to write to it.",
].join(" ");

const PLAN =
   "For work with several steps, keep a task list with TaskCreate and TaskUpdate; the user watches it live on the task.";
const RESUMED_PLAN =
   "Your task list from earlier turns is still there; call TaskList before carrying on.";

export function runPrompt(task: Task, history: Update[], timeZone: string): string {
   const links = task.links.map(
      (link) => `- ${link.kind}: ${link.url}${link.label ? ` (${link.label})` : ""}`,
   );
   return [
      `The user has assigned you task ${task.id} in their worklog.`,
      `# ${task.title}`,
      task.description,
      ...(links.length > 0 ? ["## Links", links.join("\n")] : []),
      ...(history.length > 0
         ? ["## Updates and comments so far, oldest first", ...notes(history, timeZone)]
         : []),
      "## How your answer reaches the user",
      `${ANSWER} ${PLAN}`,
   ].join("\n\n");
}

/** A later turn in the same session: only what was posted on the task since the last one began. */
export function replyPrompt(task: Task, posted: Update[], timeZone: string): string {
   const news =
      posted.length > 0
         ? ["## Posted since your last turn, oldest first", ...notes(posted, timeZone)]
         : ["The user handed the task back to you without a comment: carry on where you left off."];
   return [
      `Task ${task.id} in the worklog is back with you.`,
      ...news,
      "## How your answer reaches the user",
      `${ANSWER} ${PLAN} ${RESUMED_PLAN}`,
   ].join("\n\n");
}

function notes(updates: Update[], timeZone: string): string[] {
   return updates.map((update) => {
      const when = `${localDateOf(update.at, timeZone)} ${localTimeOf(update.at, timeZone)}`;
      return `### ${when} · ${who(update.by)} · ${update.kind}\n\n${update.body}`;
   });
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

function who(actor: Actor): string {
   if (actor.type === "user") return "the user";
   if (actor.type === "system") return "a routine";
   return `${actor.type}/${actor.name}`;
}

function duration(ms: number): string {
   const seconds = Math.round(ms / 1000);
   return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}
