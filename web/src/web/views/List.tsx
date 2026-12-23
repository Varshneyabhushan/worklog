import { Pills } from "../../shared/TaskCard";
import type { Task } from "../../shared/types";
import { href } from "../router";
import { LIST_STATUS_LABELS, listStatus } from "../taskFilter";
import { asTree } from "../taskTree";

export function List({ tasks, today }: { tasks: Task[]; today: string }) {
   const now = new Date();
   return (
      <>
         <p className="muted">
            {tasks.length} {tasks.length === 1 ? "task" : "tasks"}
         </p>
         {tasks.length > 0 && (
            <ul className="tasks-rows">
               {asTree(tasks).map(({ task, child, orphan }) => (
                  <li key={task.id} className={child ? "tree-child" : undefined}>
                     <span className="stub">{task.id}</span>
                     <span className="tasks-row-title">
                        {child && task.parentId && (
                           <span className="visually-hidden">sub-task of {task.parentId} </span>
                        )}
                        {orphan && task.parentId && (
                           <a className="parent" href={href.task(task.parentId)}>
                              ↳ {task.parentId}
                           </a>
                        )}
                        <a href={href.task(task.id)}>{task.title}</a>
                     </span>
                     <div>
                        <Pills task={task} today={today} now={now} />
                     </div>
                     <span className={`tasks-status ${listStatus(task)}`}>
                        {LIST_STATUS_LABELS[listStatus(task)]}
                     </span>
                  </li>
               ))}
            </ul>
         )}
      </>
   );
}
