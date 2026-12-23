import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { actorKey } from "../../shared/actors";
import { api, errorText } from "../api";
import { href, type TaskLayout } from "../router";
import {
   filterTasks,
   LIST_STATUS_LABELS,
   LIST_STATUSES,
   readLayout,
   saveLayout,
   type ListStatus,
} from "../taskFilter";
import { Board } from "./Board";
import { List } from "./List";

const OPEN: ListStatus[] = ["backlog", "picked", "waiting", "in_review"];
const LAYOUTS: { layout: TaskLayout; label: string }[] = [
   { layout: "board", label: "Board" },
   { layout: "list", label: "List" },
];

export function Tasks({ layout: requested }: { layout: TaskLayout | null }) {
   const layout = requested ?? readLayout();
   const [statuses, setStatuses] = useState<ListStatus[]>(OPEN);
   const [tag, setTag] = useState("");
   const [assignee, setAssignee] = useState("");
   const [query, setQuery] = useState("");
   const search = useDeferredValue(query.trim());

   const tasks = useQuery({ queryKey: ["tasks", "all"], queryFn: () => api.tasks() });
   const today = useQuery({ queryKey: ["today"], queryFn: api.today });
   const hits = useQuery({
      queryKey: ["search", search],
      queryFn: () => api.search(search),
      enabled: search !== "",
   });

   const all = tasks.data ?? [];
   const tags = [...new Set(all.flatMap((task) => task.tags))].sort();
   const assignees = [...new Set(all.map((task) => actorKey(task.assignee)))].sort();
   const filter = {
      matched:
         search === ""
            ? null
            : new Set(hits.data?.flatMap((hit) => (hit.taskId ? [hit.taskId] : []))),
      tag,
      assignee,
      statuses,
   };
   const notes = hits.data?.filter((hit) => hit.kind === "note") ?? [];

   const toggle = (status: ListStatus) =>
      setStatuses((current) =>
         current.includes(status) ? current.filter((s) => s !== status) : [...current, status],
      );
   const switchTo = (next: TaskLayout) => {
      saveLayout(next);
      location.hash = href.tasks(next);
   };

   return (
      <div className="tasks-page">
         <form className="tasks-filters" role="search" onSubmit={(event) => event.preventDefault()}>
            <input
               type="search"
               placeholder="Search tasks, updates and notes"
               value={query}
               onChange={(event) => setQuery(event.target.value)}
               aria-label="Search"
            />
            {layout === "list" && (
               <div className="tasks-statuses" role="group" aria-label="Statuses">
                  {LIST_STATUSES.map((status) => (
                     <label key={status}>
                        <input
                           type="checkbox"
                           checked={statuses.includes(status)}
                           onChange={() => toggle(status)}
                        />
                        {LIST_STATUS_LABELS[status]}
                     </label>
                  ))}
               </div>
            )}
            <select
               className="tasks-tag"
               value={tag}
               onChange={(event) => setTag(event.target.value)}
               aria-label="Tag"
            >
               <option value="">Any tag</option>
               {tags.map((name) => (
                  <option key={name}>{name}</option>
               ))}
            </select>
            <select
               value={assignee}
               onChange={(event) => setAssignee(event.target.value)}
               aria-label="Assignee"
            >
               <option value="">Anyone</option>
               {assignees.map((key) => (
                  <option key={key} value={key}>
                     {key === "self" ? "Me" : key}
                  </option>
               ))}
            </select>
            <div className="seg tasks-layout" role="group" aria-label="Layout">
               {LAYOUTS.map((item) => (
                  <button
                     key={item.layout}
                     type="button"
                     aria-pressed={layout === item.layout}
                     onClick={() => switchTo(item.layout)}
                  >
                     {item.label}
                  </button>
               ))}
            </div>
         </form>

         {tasks.isPending || today.isPending ? (
            <p className="muted">Loading tasks…</p>
         ) : tasks.isError ? (
            <p className="muted">Could not load tasks. {errorText(tasks.error)}</p>
         ) : layout === "board" ? (
            <Board
               tasks={filterTasks(
                  all.filter((task) => task.status !== "done" && task.status !== "dropped"),
                  filter,
                  false,
               )}
               done={filterTasks(today.data?.progress.done ?? [], filter, false)}
               today={today.data?.date ?? ""}
            />
         ) : (
            <List tasks={filterTasks(all, filter, true)} today={today.data?.date ?? ""} />
         )}

         {layout === "list" && notes.length > 0 && (
            <section>
               <h2>In day notes</h2>
               {notes.map((hit) => (
                  <p key={hit.ref} className="tasks-snippet">
                     {highlight(hit.snippet)}
                  </p>
               ))}
            </section>
         )}
      </div>
   );
}

/** The search index marks each match as «match». */
function highlight(snippet: string) {
   return snippet
      .split(/«|»/)
      .map((part, index) => (index % 2 === 1 ? <mark key={index}>{part}</mark> : part));
}
