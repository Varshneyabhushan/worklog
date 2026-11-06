import type { MouseEvent, ReactNode } from "react";
import { ActorBadge, isSelf } from "./actors";
import { age, chip, isOverdue, shortDate } from "./format";
import type { Task } from "./types";

interface TaskCardProps {
   task: Task;
   today: string;
   now: Date;
   showGroup?: boolean;
   focus?: boolean;
   /** Opens a link; the MCP view routes links through the host. */
   onLink?: (url: string) => void;
   title?: ReactNode;
   parentHref?: (id: string) => string;
   children?: ReactNode;
}

export function TaskCard({
   task,
   today,
   now,
   showGroup,
   focus,
   onLink,
   title,
   parentHref,
   children,
}: TaskCardProps) {
   const ref = chip(task);
   const link = task.primaryLink;
   const openLink = (event: MouseEvent) => {
      if (!onLink || !link) return;
      event.preventDefault();
      onLink(link.url);
   };

   return (
      <article className={`card${focus ? " focus" : ""}`}>
         <header className="card-head">
            <span className="stub">{task.id}</span>
            {parentHref && task.parentId && (
               <a className="parent" href={parentHref(task.parentId)}>
                  ↳ {task.parentId}
               </a>
            )}
            {ref && <span className="chip">{ref}</span>}
            {link && (
               <a
                  className="card-link"
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={openLink}
                  title={link.label ?? link.url}
               >
                  {link.kind} ↗
               </a>
            )}
            {showGroup && <span className="group">{task.displayGroup}</span>}
         </header>
         <div className="card-title">{title ?? task.title}</div>
         <Pills task={task} today={today} now={now} showReview />
         {children}
      </article>
   );
}

export function Pills({
   task,
   today,
   now,
   showReview,
}: {
   task: Task;
   today: string;
   now: Date;
   showReview?: boolean;
}) {
   const pills: ReactNode[] = [];
   if (showReview && task.isInReview) {
      pills.push(
         <span key="review" className="pill review">
            In review
         </span>,
      );
   }
   if (task.isWaiting) {
      pills.push(
         <span key="wait" className="pill wait" title={task.blockedOn ?? undefined}>
            ⌛ {task.waitingSince && <b>{age(task.waitingSince, now)}</b>} {task.blockedOn}
         </span>,
      );
   }
   if (task.priority === "high")
      pills.push(
         <span key="pri" className="pill high">
            high
         </span>,
      );
   if (task.due !== null) {
      pills.push(
         <span key="due" className={`pill due${isOverdue(task, today) ? " overdue" : ""}`}>
            due {shortDate(task.due)}
         </span>,
      );
   }
   if (task.reopenCount > 0) {
      pills.push(
         <span key="reopen" className="pill" title="times reopened">
            ↺ {task.reopenCount}
         </span>,
      );
   }
   if (!isSelf(task.assignee)) pills.push(<ActorBadge key="who" who={task.assignee} />);
   if (task.activeRun) {
      pills.push(
         <span key="run" className="pill running" title="The agent is working on it">
            working · {age(task.activeRun.at, now)}
         </span>,
      );
   }
   return pills.length > 0 ? <div className="pills">{pills}</div> : null;
}
