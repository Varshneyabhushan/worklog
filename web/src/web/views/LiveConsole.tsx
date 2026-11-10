import { useQuery } from "@tanstack/react-query";
import type { CSSProperties } from "react";
import { ActorBadge, actorKey } from "../../shared/actors";
import { elapsed } from "../../shared/format";
import type { PlanItem, Task } from "../../shared/types";
import { useNow } from "../../shared/useNow";
import { useAction } from "../actions";
import { planProgress } from "../agents";
import { api } from "../api";

const MARKS: Record<PlanItem["status"], string> = {
   completed: "✓",
   in_progress: "●",
   pending: "○",
};

export function LiveConsole({ task }: { task: Task }) {
   const run = useQuery({
      queryKey: ["run", task.id],
      queryFn: () => api.liveRun(task.id),
      enabled: task.activeRun !== null,
   });
   const agents = useQuery({ queryKey: ["agents"], queryFn: api.agents });
   const now = useNow(1000);
   const act = useAction();

   if (!task.activeRun || !run.data) return null;
   const { agent, plan, steps } = run.data;
   const color = agents.data?.find((known) => actorKey(known) === actorKey(agent))?.color;
   const progress = planProgress(plan);

   return (
      <section
         className="live-console"
         aria-live="polite"
         style={color ? ({ "--agent": color } as CSSProperties) : undefined}
      >
         <div className="live-head">
            <span className="live-dot" aria-hidden="true" />
            <ActorBadge who={agent} color={color} />
            <span className="muted">working · {elapsed(task.activeRun.at, now)}</span>
            {progress && <span className="live-count">{progress}</span>}
            <button
               type="button"
               className="quiet live-cancel"
               onClick={() => void act(() => api.cancelRun(task.id), "Run cancelled")}
            >
               Cancel
            </button>
         </div>
         {plan.length > 0 && (
            <ul className="live-plan">
               {plan.map((item, index) => (
                  <li key={index} className={item.status}>
                     {MARKS[item.status]}{" "}
                     {item.status === "in_progress"
                        ? (item.activeForm ?? item.subject)
                        : item.subject}
                  </li>
               ))}
            </ul>
         )}
         {steps.length > 0 && (
            <ul className="live-log">
               {steps.map((step, index) => (
                  <li key={index} className={step.kind} title={step.text}>
                     {step.kind === "remark" ? `“${step.text}”` : step.text}
                  </li>
               ))}
            </ul>
         )}
      </section>
   );
}
