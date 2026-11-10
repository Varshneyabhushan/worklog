import type { Actor } from "../../entities/actor";
import { applyProgress, type AgentProgress, type LiveRun } from "../../entities/run";

const NOTIFY_INTERVAL_MS = 1000;

interface Control {
   abort: AbortController;
   cancelledBy: Actor | null;
   settled: Promise<void>;
   settle: () => void;
}

/** What each run is up to while it works, and its stop switch; held in memory, gone when it settles. */
export default class LiveRuns {
   private readonly runs = new Map<string, LiveRun>();
   private readonly pending = new Map<string, NodeJS.Timeout>();
   private readonly controls = new Map<string, Control>();

   constructor(
      private readonly limit: number,
      private readonly notify: (taskId: string) => void,
      private readonly intervalMs = NOTIFY_INTERVAL_MS,
   ) {}

   start(taskId: string, agent: Actor, startedAt: Date): AbortSignal {
      this.end(taskId);
      this.settle(taskId);
      this.runs.set(taskId, { agent, startedAt: startedAt.toISOString(), plan: [], steps: [] });
      let settle = () => {};
      const settled = new Promise<void>((resolve) => (settle = resolve));
      const control = { abort: new AbortController(), cancelledBy: null, settled, settle };
      this.controls.set(taskId, control);
      return control.abort.signal;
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

   cancel(taskId: string, by: Actor): Promise<void> | null {
      const control = this.controls.get(taskId);
      if (!control) return null;
      control.cancelledBy ??= by;
      control.abort.abort();
      return control.settled;
   }

   cancelledBy(taskId: string): Actor | null {
      return this.controls.get(taskId)?.cancelledBy ?? null;
   }

   settle(taskId: string): void {
      this.controls.get(taskId)?.settle();
      this.controls.delete(taskId);
   }
}
