import type { Actor } from "../../entities/actor";
import type { Task } from "../../entities/task";
import type { Update } from "../../entities/update";
import { localDateOf, localTimeOf } from "../../utils/dates";

export function runPrompt(task: Task, history: Update[], timeZone: string): string {
   const links = task.links.map(
      (link) => `- ${link.kind}: ${link.url}${link.label ? ` (${link.label})` : ""}`,
   );
   const notes = history.map((update) => {
      const when = `${localDateOf(update.at, timeZone)} ${localTimeOf(update.at, timeZone)}`;
      return `### ${when} · ${who(update.by)} · ${update.kind}\n\n${update.body}`;
   });

   return [
      `The user has assigned you task ${task.id} in their worklog.`,
      `# ${task.title}`,
      task.description,
      ...(links.length > 0 ? ["## Links", links.join("\n")] : []),
      ...(notes.length > 0 ? ["## Updates and comments so far, oldest first", ...notes] : []),
      "## How your answer reaches the user",
      [
         "Your final message is posted on this task as your comment, exactly as you write it, and the task goes to the user for review.",
         "Make it your complete answer, standing on its own: what you found, the evidence, and what you recommend next. If you need something from the user, end with the question.",
         "The worklog is connected read-only as worklog-read, for other tasks and days; do not try to write to it.",
      ].join(" "),
   ].join("\n\n");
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
   const lines = ["", "", "---", facts.join(" · ")];
   if (sessionId !== null) lines.push(`Session ${sessionId}: claude --resume ${sessionId}`);
   if (refusedTools.length > 0) lines.push(`Refused without asking: ${refusedTools.join(", ")}`);
   return lines.join("\n");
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
