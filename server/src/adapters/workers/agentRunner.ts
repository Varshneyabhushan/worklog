import type { Logger } from "pino";
import type AbandonRunsUseCase from "../../useCases/abandonRuns";
import type ListPendingRunsUseCase from "../../useCases/listPendingRuns";
import type RunAgentUseCase from "../../useCases/runAgent";
import type WatchChangesUseCase from "../../useCases/watchChanges";

export interface AgentRunnerDependencies {
   watchChanges: WatchChangesUseCase;
   listPendingRuns: ListPendingRunsUseCase;
   runAgent: RunAgentUseCase;
   abandonRuns: AbandonRunsUseCase;
   logger: Logger;
}

const COALESCE_MS = 250;

/**
 * Turns an assignment into a run: whenever a task changes, starts the agent of every task that
 * is waiting for one. Returns the stop function; runs already going finish on their own.
 */
export function startAgentRunner(deps: AgentRunnerDependencies): () => void {
   const { logger } = deps;
   const starting = new Set<string>();

   const run = (id: string) => {
      starting.add(id);
      logger.info({ task: id }, "agent run started");
      deps.runAgent
         .execute({ id })
         .then((task) => logger.info({ task: id, status: task.status }, "agent run finished"))
         .catch((err) => logger.error({ err, task: id }, "agent run failed"))
         .finally(() => starting.delete(id));
   };

   const startPending = () =>
      deps.listPendingRuns
         .execute()
         .then((ids) => ids.filter((id) => !starting.has(id)).forEach(run))
         .catch((err) => logger.error({ err }, "listing pending runs failed"));

   let pending: NodeJS.Timeout | null = null;
   let stopped = false;
   const unsubscribe = deps.watchChanges.execute((change) => {
      if (change.kind !== "task" || pending !== null || stopped) return;
      pending = setTimeout(() => {
         pending = null;
         void startPending();
      }, COALESCE_MS);
   });

   void deps.abandonRuns
      .execute()
      .then((ids) => {
         if (ids.length > 0) logger.warn({ tasks: ids }, "closed runs left open by the last stop");
      })
      .catch((err) => logger.error({ err }, "closing abandoned runs failed"))
      .then(() => (stopped ? undefined : startPending()));

   return () => {
      stopped = true;
      unsubscribe();
      if (pending !== null) clearTimeout(pending);
   };
}
