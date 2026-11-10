import type { Actor } from "../actor";

export type PlanStatus = "pending" | "in_progress" | "completed";

export interface PlanItem {
   subject: string;
   activeForm: string | null;
   status: PlanStatus;
}

export type AgentProgress =
   | { kind: "action"; text: string }
   | { kind: "remark"; text: string }
   | { kind: "plan"; items: PlanItem[] };

export interface LiveStep {
   at: string;
   kind: "action" | "remark";
   text: string;
}

/** What a run is up to while it works; never stored. */
export interface LiveRun {
   agent: Actor;
   startedAt: string;
   plan: PlanItem[];
   steps: LiveStep[];
}

export const MAX_STEP_TEXT = 200;

const capped = (text: string) =>
   text.length <= MAX_STEP_TEXT ? text : text.slice(0, MAX_STEP_TEXT - 1) + "…";

export function applyProgress(
   run: LiveRun,
   progress: AgentProgress,
   at: Date,
   limit: number,
): LiveRun {
   if (progress.kind === "plan") return { ...run, plan: progress.items };
   const step = {
      at: at.toISOString(),
      kind: progress.kind,
      text: capped(progress.text),
   };
   return { ...run, steps: limit < 1 ? [] : [...run.steps, step].slice(-Math.floor(limit)) };
}
