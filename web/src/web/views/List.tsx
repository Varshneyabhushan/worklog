import { STATUS_LABELS } from "../../shared/format";
import { Pills } from "../../shared/TaskCard";
import type { Task } from "../../shared/types";
import { href } from "../router";

export function List({ tasks, today }: { tasks: Task[]; today: string }) {
   const now = new Date();
   return (
      <>
         <p className="muted">
            {tasks.length} {tasks.length === 1 ? "task" : "tasks"}
         </p>
         {tasks.length > 0 && (
            <ul className="tasks-rows">
               {tasks.map((task) => (
                  <li key={task.id} className={task.parentId ? "sub" : undefined}>
                     <span className="stub">{task.id}</span>
                     <a className="tasks-row-title" href={href.task(task.id)}>
                        {task.title}
                     </a>
                     <div>
                        <Pills task={task} today={today} now={now} />
                     </div>
                     <span className={`tasks-status ${task.status}`}>
                        {STATUS_LABELS[task.status]}
                     </span>
                  </li>
               ))}
            </ul>
         )}
      </>
   );
}
