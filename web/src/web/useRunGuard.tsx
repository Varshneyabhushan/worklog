import { useState } from "react";
import type { Task } from "../shared/types";
import { useAction, useNotice } from "./actions";
import { ApiError, api } from "./api";
import { ConfirmDialog, type ConfirmRequest } from "./ConfirmDialog";

export function cancelQuestion(running: string, target: string | null): string {
   const ask = target === null ? "post this" : `reassign this to ${target}`;
   return `${running} is still running. Do you want to cancel it and ${ask}?`;
}

export async function cancelThenRetry(
   cancel: () => Promise<unknown>,
   change: () => Promise<unknown>,
): Promise<void> {
   // the run may have ended while the dialog was open; the change is then free to go
   await cancel().catch((err: unknown) => {
      if (!(err instanceof ApiError && err.code === "TASK_RUN_CONFLICT")) throw err;
   });
   await change();
}

/** Runs a change that the service refuses while an agent works, offering to cancel the run first. */
export function useRunGuard() {
   const act = useAction();
   const notice = useNotice();
   const [request, setRequest] = useState<ConfirmRequest | null>(null);

   const guard = async (
      task: Task,
      target: string | null,
      change: () => Promise<unknown>,
      done?: string,
   ): Promise<boolean> => {
      let running = false;
      const tried = await act(() =>
         change().catch((err: unknown) => {
            if (!(err instanceof ApiError && err.code === "TASK_RUN_GOING")) throw err;
            running = true;
         }),
      );
      if (!tried) return false;
      if (!running) {
         if (done) notice({ text: done, isError: false });
         return true;
      }
      const confirmed = await new Promise<boolean>((resolve) =>
         setRequest({
            question: cancelQuestion(task.activeRun?.by.name ?? "The agent", target),
            confirm: target === null ? "Cancel and post" : "Cancel and reassign",
            keep: "Keep it running",
            onAnswer: (answer) => {
               setRequest(null);
               resolve(answer);
            },
         }),
      );
      if (!confirmed) return false;
      return act(() => cancelThenRetry(() => api.cancelRun(task.id), change), done);
   };

   return { guard, dialog: <ConfirmDialog request={request} /> };
}
