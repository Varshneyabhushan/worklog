import { useState } from "react";
import { STATUS_LABELS } from "../shared/format";
import type { Actor, Task, TaskStatus } from "../shared/types";
import { useAction } from "./actions";
import { api } from "./api";
import { planMove } from "./moves";
import { PromptDialog, type PromptRequest } from "./PromptDialog";
import { useRunGuard } from "./useRunGuard";

/** Moves a task or replies to its agent, asking for the comment or reason the service needs. */
export function useTaskMoves() {
   const act = useAction();
   const [request, setRequest] = useState<PromptRequest | null>(null);
   const { guard, dialog: runDialog } = useRunGuard();

   const perform = (task: Task, to: TaskStatus) => {
      const move = planMove(task.status, to);
      if (move === null) return;
      if (move.kind === "refused") {
         void act(() => Promise.reject(new Error(move.reason)));
      } else if (move.kind === "move") {
         void act(
            () => api.move(task.id, move.to),
            `${task.id} moved to ${STATUS_LABELS[move.to].toLowerCase()}`,
            () => api.undo(task.id),
         );
      } else if (move.kind === "review" && move.decision === "done") {
         void act(() => api.review(task.id, "done"), `${task.id} done`);
      } else if (move.kind === "review") {
         setRequest({
            title: `Send ${task.id} back to picked`,
            label: "What is left to do",
            confirm: "Send back",
            required: true,
            onSubmit: (comment) => void act(() => api.review(task.id, "picked", comment)),
         });
      } else {
         setRequest({
            title: `Reopen ${task.id}`,
            label: "Why it is open again",
            confirm: "Reopen",
            required: true,
            onSubmit: (reason) => void act(() => api.reopen(task.id, move.to, reason)),
         });
      }
   };

   const wait = (task: Task) => {
      if (task.status !== "backlog" && task.status !== "picked") {
         void act(() => Promise.reject(new Error("Only a backlog or picked task can wait.")));
         return;
      }
      setRequest({
         title: `${task.id} is waiting`,
         label: "What it is waiting on",
         confirm: "Wait",
         required: true,
         onSubmit: (reason) =>
            void act(async () => {
               if (task.status === "backlog") await api.move(task.id, "picked");
               await api.editTask(task.id, { blockedOn: reason });
            }),
      });
   };

   const resume = (task: Task) =>
      void act(async () => {
         if (task.status === "backlog") await api.move(task.id, "picked");
         await api.editTask(task.id, { blockedOn: null });
      });

   const reply = (task: Task, agent: Actor) =>
      setRequest({
         title: `Reply to ${agent.name} on ${task.id}`,
         label: "Your reply; the task goes back to the agent",
         confirm: "Reply",
         required: true,
         onSubmit: (comment) =>
            void guard(
               task,
               null,
               () => api.review(task.id, "reply", comment),
               `Sent to ${agent.name}`,
            ),
      });

   const dialog = (
      <>
         <PromptDialog request={request} onClose={() => setRequest(null)} />
         {runDialog}
      </>
   );
   return { perform, wait, resume, reply, dialog };
}
