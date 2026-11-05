import { useState, type DragEvent } from "react";
import { TaskCard } from "../../shared/TaskCard";
import type { Task, TaskStatus } from "../../shared/types";
import { href } from "../router";
import { asTree } from "../taskTree";
import { useTaskMoves } from "../useTaskMoves";

const COLUMNS: { status: TaskStatus; label: string; empty: string }[] = [
   { status: "backlog", label: "Backlog", empty: "Nothing set aside." },
   { status: "picked", label: "Picked", empty: "Drag a backlog task here to plan it." },
   { status: "in_review", label: "In review", empty: "Nothing waiting for your review." },
   { status: "done", label: "Done today", empty: "Nothing finished yet today." },
];

export function Board({ tasks, done, today }: { tasks: Task[]; done: Task[]; today: string }) {
   const { perform, dialog } = useTaskMoves();
   const [dragging, setDragging] = useState<Task | null>(null);
   const [over, setOver] = useState<TaskStatus | null>(null);

   const now = new Date();
   const byStatus = (status: TaskStatus): Task[] =>
      status === "done" ? done : tasks.filter((task) => task.status === status);

   const drop = (status: TaskStatus) => (event: DragEvent) => {
      event.preventDefault();
      setOver(null);
      if (dragging) perform(dragging, status);
      setDragging(null);
   };

   return (
      <div className="board">
         {COLUMNS.map((column) => {
            const shown = byStatus(column.status);
            return (
               <section
                  key={column.status}
                  className={`column${over === column.status ? " over" : ""}`}
                  onDragOver={(event) => {
                     event.preventDefault();
                     setOver(column.status);
                  }}
                  onDragLeave={() => setOver(null)}
                  onDrop={drop(column.status)}
               >
                  <h2>
                     {column.label} <span className="count">{shown.length}</span>
                  </h2>
                  {shown.length === 0 && <p className="empty">{column.empty}</p>}
                  {asTree(shown).map(({ task, child, orphan }) => (
                     <div
                        key={task.id}
                        draggable
                        onDragStart={() => setDragging(task)}
                        onDragEnd={() => setDragging(null)}
                        className={child ? "tree-child" : undefined}
                     >
                        <TaskCard
                           task={task}
                           today={today}
                           now={now}
                           showGroup
                           parentHref={orphan ? href.task : undefined}
                           title={<a href={href.task(task.id)}>{task.title}</a>}
                        >
                           {task.isInReview && (
                              <div className="row">
                                 <button className="primary" onClick={() => perform(task, "done")}>
                                    Mark done
                                 </button>
                                 <button onClick={() => perform(task, "picked")}>Send back</button>
                              </div>
                           )}
                        </TaskCard>
                     </div>
                  ))}
               </section>
            );
         })}
         {dialog}
      </div>
   );
}
