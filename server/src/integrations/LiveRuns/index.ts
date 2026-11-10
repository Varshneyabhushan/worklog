import type { Actor } from "../../entities/actor";
import { applyProgress, type AgentProgress, type LiveRun } from "../../entities/run";

const NOTIFY_INTERVAL_MS = 1000;

/** What each run is up to while it works, held in memory and gone when it settles. */
export default class LiveRuns {
   private readonly runs = new Map<string, LiveRun>();
   private readonly pending = new Map<string, NodeJS.Timeout>();

   constructor(
      private readonly limit: number,
      private readonly notify: (taskId: string) => void,
      private readonly intervalMs = NOTIFY_INTERVAL_MS,
   ) {}

   start(taskId: string, agent: Actor, startedAt: Date): void {
      this.end(taskId);
      this.runs.set(taskId, { agent, startedAt: startedAt.toISOString(), plan: [], steps: [] });
   }

   apply(taskId: string, progress: AgentProgress, at: Date): void {
      const run = this.runs.get(taskId);
      if (!run) return;
      this.runs.set(taskId, applyProgress(run, progress, at, this.limit));
      if (this.pending.has(taskId)) return;
      const timer = setTimeout(() => {
         this.pending.delete(taskId);
         this.notify(taskId);
      }, this.intervalMs);
      timer.unref();
      this.pending.set(taskId, timer);
   }

   end(taskId: string): void {
      this.runs.delete(taskId);
      clearTimeout(this.pending.get(taskId));
      this.pending.delete(taskId);
   }

   get(taskId: string): LiveRun | null {
      return this.runs.get(taskId) ?? null;
   }
}
