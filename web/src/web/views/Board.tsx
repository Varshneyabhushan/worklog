import { useState, type DragEvent } from "react";
import { TaskCard } from "../../shared/TaskCard";
import type { Task, TaskStatus } from "../../shared/types";
import { href } from "../router";
import { asTree } from "../taskTree";
import { useTaskMoves } from "../useTaskMoves";

type Lane = TaskStatus | "waiting";

const COLUMNS: { lane: Lane; label: string; empty: string }[] = [
   { lane: "backlog", label: "Backlog", empty: "Nothing set aside." },
   { lane: "picked", label: "Picked", empty: "Drag a backlog task here to plan it." },
   { lane: "waiting", label: "Waiting", empty: "Nothing blocked." },
   { lane: "in_review", label: "In review", empty: "Nothing waiting for your review." },
   { lane: "done", label: "Done today", empty: "Nothing finished yet today." },
];

const laneOf = (task: Task): Lane =>
   task.status === "picked" && task.isWaiting ? "waiting" : task.status;

export function Board({ tasks, done, today }: { tasks: Task[]; done: Task[]; today: string }) {
   const { perform, wait, resume, dialog } = useTaskMoves();
   const [dragging, setDragging] = useState<Task | null>(null);
   const [over, setOver] = useState<Lane | null>(null);

   const now = new Date();
   const inLane = (lane: Lane): Task[] =>
      lane === "done" ? done : tasks.filter((task) => laneOf(task) === lane);

   const moveTo = (task: Task, lane: Lane) => {
      if (lane === laneOf(task)) return;
      if (lane === "waiting") wait(task);
      else if (lane === "picked" && task.isWaiting) resume(task);
      else perform(task, lane);
   };

   const drop = (lane: Lane) => (event: DragEvent) => {
      event.preventDefault();
      setOver(null);
      if (dragging) moveTo(dragging, lane);
      setDragging(null);
   };

   return (
      <div className="board">
         {COLUMNS.map((column) => {
            const shown = inLane(column.lane);
            return (
               <section
                  key={column.lane}
                  className={`column${over === column.lane ? " over" : ""}`}
                  onDragOver={(event) => {
                     event.preventDefault();
                     setOver(column.lane);
                  }}
                  onDragLeave={() => setOver(null)}
                  onDrop={drop(column.lane)}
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
