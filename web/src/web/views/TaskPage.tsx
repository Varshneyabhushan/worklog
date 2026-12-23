import { useQuery } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ActorBadge, actorKey, isSelf } from "../../shared/actors";
import { chip, localDate, localTime, shortDate, STATUS_LABELS } from "../../shared/format";
import { Markdown } from "../../shared/markdown";
import { TaskCard } from "../../shared/TaskCard";
import {
   PRIORITIES,
   type Actor,
   type Agent,
   type Priority,
   type Task,
   type TaskStatus,
   type Update,
} from "../../shared/types";
import { useAction } from "../actions";
import { agentSummary, completeMention, mentionAt, mentionMatches, mentionRef } from "../agents";
import { api, errorText, type TaskPatch } from "../api";
import { timeline } from "../history";
import { href } from "../router";
import { useRunGuard } from "../useRunGuard";
import { useTaskMoves } from "../useTaskMoves";
import { LiveConsole } from "./LiveConsole";

const ACTIONS: Record<TaskStatus, { to: TaskStatus; label: string }[]> = {
   backlog: [
      { to: "picked", label: "Pick" },
      { to: "done", label: "Mark done" },
      { to: "dropped", label: "Drop" },
   ],
   picked: [
      { to: "done", label: "Mark done" },
      { to: "in_review", label: "Send to review" },
      { to: "backlog", label: "Move to backlog" },
      { to: "dropped", label: "Drop" },
   ],
   in_review: [
      { to: "done", label: "Mark done" },
      { to: "picked", label: "Send back" },
   ],
   done: [
      { to: "picked", label: "Reopen" },
      { to: "backlog", label: "Reopen to backlog" },
   ],
   dropped: [
      { to: "picked", label: "Reopen" },
      { to: "backlog", label: "Reopen to backlog" },
   ],
};

export function TaskPage({ id }: { id: string }) {
   const detail = useQuery({ queryKey: ["task", id], queryFn: () => api.task(id) });
   const today = useQuery({ queryKey: ["today"], queryFn: api.today });
   const act = useAction();
   const { perform, reply, dialog } = useTaskMoves();
   const { guard, dialog: runDialog } = useRunGuard();

   if (detail.isPending) return <p className="muted">Loading {id}…</p>;
   if (detail.isError) return <p className="muted">{errorText(detail.error)}</p>;

   const { task, updates, subTasks } = detail.data;
   const timeZone = today.data?.timeZone;
   const save = (patch: TaskPatch) => act(() => api.editTask(task.id, patch), "Saved");
   const ref = chip(task);

   return (
      <article className="task-page">
         <header className="task-head">
            <p className="task-meta">
               <span className="stub">{task.id}</span>
               {ref && <span className="chip">{ref}</span>}
               <span className={`status-label ${task.status}`}>{STATUS_LABELS[task.status]}</span>
               {task.parentId && (
                  <span>
                     part of <a href={href.task(task.parentId)}>{task.parentId}</a>
                  </span>
               )}
            </p>
            <EditableTitle task={task} onSave={(title) => save({ title })} />
            <div className="row wrap task-actions">
               {ACTIONS[task.status]
                  .filter((action) => action.to !== "dropped")
                  .map((action) => (
                     <button
                        key={action.to}
                        className={action.to === "done" ? "primary" : undefined}
                        onClick={() => perform(task, action.to)}
                     >
                        {action.label}
                     </button>
                  ))}
               {task.isInReview && task.lastRunAgent && (
                  <button onClick={() => reply(task, task.lastRunAgent!)}>
                     Reply to {task.lastRunAgent.name}
                  </button>
               )}
               <button className="quiet" onClick={() => act(() => api.undo(task.id), "Undone")}>
                  Undo last change
               </button>
               {ACTIONS[task.status].some((action) => action.to === "dropped") && (
                  <button className="danger" onClick={() => perform(task, "dropped")}>
                     Drop
                  </button>
               )}
            </div>
         </header>

         <div className="task-body">
            <Description task={task} onSave={(description) => save({ description })} />

            {subTasks.length > 0 && (
               <section>
                  <h2>Sub-tasks</h2>
                  <div className="rows">
                     {subTasks.map((sub) => (
                        <TaskCard
                           key={sub.id}
                           task={sub}
                           today={today.data?.date ?? ""}
                           now={new Date()}
                           title={
                              <>
                                 <a href={href.task(sub.id)}>{sub.title}</a>{" "}
                                 <span className={`status-label ${sub.status}`}>
                                    {STATUS_LABELS[sub.status]}
                                 </span>
                              </>
                           }
                        />
                     ))}
                  </div>
               </section>
            )}
         </div>

         <section className="task-history">
            <h2>
               History and updates{" "}
               <button
                  className="quiet"
                  onClick={() =>
                     document
                        .querySelector(".timeline > li:last-child")
                        ?.scrollIntoView({ behavior: "smooth", block: "center" })
                  }
               >
                  Jump to latest
               </button>
            </h2>
            <ol className="timeline">
               {timeline(task.events, updates).map((entry, index) => (
                  <li key={index} className={entry.kind}>
                     <time dateTime={entry.at} title={entry.at}>
                        {shortDate(localDate(entry.at, timeZone))} {localTime(entry.at, timeZone)}
                     </time>
                     {!isSelf(entry.by) && <ActorBadge who={entry.by} />}
                     {entry.kind === "update" && entry.run && (
                        <span className="run-info" tabIndex={0} aria-label="Run details">
                           i
                           <span className="run-facts" role="tooltip">
                              {entry.run.lines.map((line) => (
                                 <span key={line}>{line}</span>
                              ))}
                              {entry.run.resume && <CopyLine text={entry.run.resume} />}
                           </span>
                        </span>
                     )}
                     {entry.kind === "event" ? (
                        <span className="muted">{entry.text}</span>
                     ) : (
                        <div className={entry.update.kind}>
                           <Clamped>
                              <Markdown text={entry.update.body} />
                           </Clamped>
                           {entry.update.kind === "comment" && (
                              <span className="pill">comment</span>
                           )}
                           <button
                              className="quiet"
                              onClick={() =>
                                 act(() =>
                                    api.setKind(
                                       entry.update.id,
                                       entry.update.kind === "update" ? "comment" : "update",
                                    ),
                                 )
                              }
                           >
                              {entry.update.kind === "update"
                                 ? "Make it a comment"
                                 : "Make it an update"}
                           </button>
                        </div>
                     )}
                  </li>
               ))}
            </ol>
            <LiveConsole task={task} />
            <AddUpdate
               onAdd={(body, kind) =>
                  guard(
                     task,
                     null,
                     () => api.addUpdate(task.id, body, kind),
                     kind === "update" ? "Update posted" : "Comment posted",
                  )
               }
            />
         </section>

         <aside className="task-fields">
            <Fields
               task={task}
               onSave={save}
               onAssign={(assignee) =>
                  void guard(task, isSelf(assignee) ? "you" : assignee.name, () =>
                     api.editTask(task.id, { assignee }),
                  )
               }
            />
            {task.links.length > 0 && (
               <section>
                  <h2>Links</h2>
                  <ul className="links">
                     {task.links.map((link) => (
                        <li key={link.url}>
                           <span className="muted">{link.kind}</span>{" "}
                           <a href={link.url} target="_blank" rel="noreferrer">
                              {link.label ?? link.url}
                           </a>
                        </li>
                     ))}
                  </ul>
               </section>
            )}
            {task.importedFrom && <p className="muted small">Imported from {task.importedFrom}</p>}
         </aside>
         {dialog}
         {runDialog}
      </article>
   );
}

function Clamped({ children }: { children: ReactNode }) {
   const box = useRef<HTMLDivElement>(null);
   const [open, setOpen] = useState(false);
   const [long, setLong] = useState(false);
   useLayoutEffect(() => {
      const el = box.current;
      if (el && !open) setLong(el.scrollHeight > el.clientHeight + 4);
   }, [children, open]);
   return (
      <>
         <div ref={box} className={open ? undefined : "clamped"}>
            {children}
         </div>
         {long && (
            <button className="quiet" onClick={() => setOpen(!open)}>
               {open ? "Show less" : "Show more"}
            </button>
         )}
      </>
   );
}

function CopyLine({ text }: { text: string }) {
   const act = useAction();
   return (
      <span className="copy-line">
         <code>{text}</code>
         <button
            type="button"
            className="quiet"
            onClick={() => act(() => navigator.clipboard.writeText(text), "Copied")}
         >
            Copy
         </button>
      </span>
   );
}

function EditableTitle({ task, onSave }: { task: Task; onSave: (title: string) => void }) {
   const [draft, setDraft] = useState<string | null>(null);
   if (draft === null) {
      return (
         <h1 className="task-title">
            {task.title}{" "}
            <button className="quiet" onClick={() => setDraft(task.title)}>
               Edit title
            </button>
         </h1>
      );
   }
   return (
      <form
         className="row"
         onSubmit={(event) => {
            event.preventDefault();
            if (draft.trim() !== "" && draft !== task.title) onSave(draft.trim());
            setDraft(null);
         }}
      >
         <input
            className="title-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            aria-label="Title"
            autoFocus
         />
         <button type="submit" className="primary">
            Save
         </button>
         <button type="button" onClick={() => setDraft(null)}>
            Cancel
         </button>
      </form>
   );
}

function Description({ task, onSave }: { task: Task; onSave: (text: string) => Promise<boolean> }) {
   const [draft, setDraft] = useState<string | null>(null);
   if (draft === null) {
      return (
         <section className="description">
            <h2>
               Description{" "}
               <button className="quiet" onClick={() => setDraft(task.description)}>
                  Edit
               </button>
            </h2>
            <Markdown text={task.description} />
         </section>
      );
   }
   return (
      <section className="description">
         <h2>Description</h2>
         <textarea
            rows={12}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            aria-label="Description"
         />
         <div className="row">
            <button
               className="primary"
               disabled={draft.trim() === ""}
               onClick={async () => {
                  if (await onSave(draft)) setDraft(null);
               }}
            >
               Save description
            </button>
            <button onClick={() => setDraft(null)}>Cancel</button>
         </div>
      </section>
   );
}

function AddUpdate({ onAdd }: { onAdd: (body: string, kind: Update["kind"]) => Promise<boolean> }) {
   const [body, setBody] = useState("");
   const [kind, setKind] = useState<Update["kind"]>("update");
   const [caret, setCaret] = useState(0);
   const [active, setActive] = useState(0);
   const [dismissed, setDismissed] = useState<number | null>(null);
   const box = useRef<HTMLTextAreaElement>(null);
   const placeCaret = useRef<number | null>(null);
   const agents = useQuery({ queryKey: ["agents"], queryFn: api.agents });
   const all = agents.data ?? [];

   const draft = mentionAt(body, caret);
   const matches = draft && draft.start !== dismissed ? mentionMatches(all, draft.query) : [];
   const open = matches.length > 0;
   const chosen = Math.min(active, matches.length - 1);

   useLayoutEffect(() => {
      if (placeCaret.current === null || !box.current) return;
      box.current.setSelectionRange(placeCaret.current, placeCaret.current);
      setCaret(placeCaret.current);
      placeCaret.current = null;
   }, [body]);

   const complete = (agent: Agent) => {
      if (!draft) return;
      const next = completeMention(body, draft, caret, mentionRef(agent, all));
      placeCaret.current = next.caret;
      setBody(next.text);
      setKind("comment");
      box.current?.focus();
   };
   const prefix = (agent: Agent) => {
      setBody((text) => `@${mentionRef(agent, all)} ${text}`);
      setKind("comment");
   };
   const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
         event.preventDefault();
         if (body.trim() !== "") event.currentTarget.form?.requestSubmit();
         return;
      }
      if (!open || !draft) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
         const step = event.key === "ArrowDown" ? 1 : -1;
         setActive((chosen + step + matches.length) % matches.length);
      } else if (event.key === "Enter" || event.key === "Tab") {
         complete(matches[chosen]);
      } else if (event.key === "Escape") {
         setDismissed(draft.start);
      } else {
         return;
      }
      event.preventDefault();
   };

   return (
      <form
         className="add-update"
         onSubmit={async (event) => {
            event.preventDefault();
            if (await onAdd(body.trim(), kind)) {
               setBody("");
               setKind("update");
            }
         }}
      >
         <div className="mention-field">
            <textarea
               ref={box}
               rows={3}
               placeholder={
                  kind === "update"
                     ? "What changed? It goes into today's Summary."
                     : "A comment on this task, kept out of the Summary. @agent hands the task to it."
               }
               value={body}
               onChange={(event) => {
                  setBody(event.target.value);
                  setCaret(event.target.selectionStart);
                  setActive(0);
               }}
               onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
               onKeyDown={onKeyDown}
               onBlur={() => draft && setDismissed(draft.start)}
               onFocus={() => setDismissed(null)}
               aria-label="New update"
               role="combobox"
               aria-expanded={open}
               aria-controls="mention-list"
               aria-autocomplete="list"
               aria-activedescendant={open ? `mention-${chosen}` : undefined}
            />
            {open && (
               <ul className="mention-list" id="mention-list" role="listbox">
                  {matches.map((agent, index) => (
                     <li
                        key={actorKey(agent)}
                        id={`mention-${index}`}
                        role="option"
                        aria-selected={index === chosen}
                        onMouseDown={(event) => {
                           event.preventDefault();
                           complete(agent);
                        }}
                        onMouseEnter={() => setActive(index)}
                     >
                        <ActorBadge who={agent} color={agent.color} />
                        <span className="muted small">{agentSummary(agent.description)}</span>
                     </li>
                  ))}
               </ul>
            )}
         </div>
         {all.length > 0 && (
            <div className="mentions">
               <span className="muted small">Hand it to</span>
               {all.map((agent) => (
                  <button
                     key={actorKey(agent)}
                     type="button"
                     className="quiet"
                     title={`Mention @${agent.name}: the task goes to it with this comment`}
                     onClick={() => prefix(agent)}
                  >
                     <ActorBadge who={agent} color={agent.color} />
                  </button>
               ))}
            </div>
         )}
         <label className="toggle">
            <input
               type="checkbox"
               checked={kind === "comment"}
               onChange={(event) => setKind(event.target.checked ? "comment" : "update")}
            />
            Comment: keep it out of the Summary
         </label>
         <button type="submit" className="primary" disabled={body.trim() === ""}>
            {kind === "update" ? "Post update" : "Post comment"}
         </button>
      </form>
   );
}

function Fields({
   task,
   onSave,
   onAssign,
}: {
   task: Task;
   onSave: (patch: TaskPatch) => void;
   onAssign: (assignee: Actor) => void;
}) {
   const text = (value: string) => (value.trim() === "" ? null : value.trim());
   return (
      <section className="fields">
         <Field label="Priority">
            <select
               value={task.priority}
               onChange={(event) => onSave({ priority: event.target.value as Priority })}
            >
               {PRIORITIES.map((priority) => (
                  <option key={priority}>{priority}</option>
               ))}
            </select>
         </Field>
         <Field label="Due">
            <input
               type="date"
               value={task.due ?? ""}
               onChange={(event) => onSave({ due: event.target.value || null })}
            />
         </Field>
         <Field label="Waiting on">
            <CommitInput
               value={task.blockedOn ?? ""}
               placeholder="Not waiting"
               onCommit={(value) => onSave({ blockedOn: text(value) })}
            />
         </Field>
         <Field label="Tags">
            <CommitInput
               value={task.tags.join(", ")}
               placeholder="First tag is the group"
               onCommit={(value) =>
                  onSave({
                     tags: value
                        .split(",")
                        .map((tag) => tag.trim())
                        .filter(Boolean),
                  })
               }
            />
         </Field>
         <Field label="Assignee">
            <AssigneePicker assignee={task.assignee} onPick={onAssign} />
         </Field>
         <Field label="Created">
            <span>{shortDate(task.createdAt)}</span>
         </Field>
         {task.doneAt && (
            <Field label="Done">
               <span>{shortDate(task.doneAt)}</span>
            </Field>
         )}
      </section>
   );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
   return (
      <label className="field">
         <span className="muted">{label}</span>
         {children}
      </label>
   );
}

/** Saves on Enter or when focus leaves, and only when the value changed. */
function CommitInput(props: {
   value: string;
   placeholder?: string;
   onCommit: (value: string) => void;
}) {
   const [draft, setDraft] = useState(props.value);
   const [seen, setSeen] = useState(props.value);
   if (props.value !== seen) {
      setSeen(props.value);
      setDraft(props.value);
   }
   const commit = () => {
      if (draft !== props.value) props.onCommit(draft);
   };
   return (
      <input
         value={draft}
         placeholder={props.placeholder}
         onChange={(event) => setDraft(event.target.value)}
         onBlur={commit}
         onKeyDown={(event) => event.key === "Enter" && commit()}
      />
   );
}

function AssigneePicker({ assignee, onPick }: { assignee: Actor; onPick: (who: Actor) => void }) {
   const agents = useQuery({ queryKey: ["agents"], queryFn: api.agents });
   const choices: Actor[] = [{ type: "user", name: "self" }, ...(agents.data ?? [])];
   if (!choices.some((who) => actorKey(who) === actorKey(assignee))) choices.push(assignee);
   return (
      <span className="assignee">
         <select
            value={actorKey(assignee)}
            onChange={(event) => {
               const picked = choices.find((who) => actorKey(who) === event.target.value);
               if (picked) onPick({ type: picked.type, name: picked.name });
            }}
            aria-label="Assignee"
         >
            {choices.map((who) => (
               <option key={actorKey(who)} value={actorKey(who)}>
                  {isSelf(who) ? "Me" : `${who.name} (${who.type})`}
               </option>
            ))}
         </select>
         {!isSelf(assignee) && <ActorBadge who={assignee} />}
      </span>
   );
}
