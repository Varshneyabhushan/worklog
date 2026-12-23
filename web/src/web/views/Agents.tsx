import { useQuery } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { ACTOR_ICONS } from "../../shared/actors";
import { age } from "../../shared/format";
import type { Agent, Task } from "../../shared/types";
import { agentSummary, agentWork } from "../agents";
import { api, errorText } from "../api";
import { href } from "../router";

const ENGINES: Partial<Record<Agent["type"], string>> = { claude: "Claude Code", codex: "Codex" };

export function Agents() {
   const agents = useQuery({ queryKey: ["agents"], queryFn: api.agents });
   const open = useQuery({
      queryKey: ["tasks", "open"],
      queryFn: () => api.tasks(["backlog", "picked", "in_review"]),
   });

   if (agents.isPending) return <p className="muted">Loading agents…</p>;
   if (agents.isError) return <p className="muted">{errorText(agents.error)}</p>;
   if (agents.data.length === 0) {
      return (
         <p className="muted">
            No agents yet. Define one in <code>~/.claude/agents</code> and it appears here.
         </p>
      );
   }

   return (
      <div className="agents">
         <p className="muted">
            Assign a task to an agent, or mention it in a comment (<code>@name</code>), and it works
            on the task and answers there.
         </p>
         <div className="agent-grid">
            {agents.data.map((agent) => (
               <AgentCard
                  key={`${agent.type}/${agent.name}`}
                  agent={agent}
                  open={open.data ?? []}
               />
            ))}
         </div>
      </div>
   );
}

function AgentCard({ agent, open }: { agent: Agent; open: Task[] }) {
   const { assigned, answered } = agentWork(agent, open);
   const style = agent.color ? ({ "--agent": agent.color } as CSSProperties) : undefined;
   return (
      <article className={`card agent-card ${agent.type}`} style={style}>
         <header className="agent-head">
            <span className="agent-icon" aria-hidden="true">
               {ACTOR_ICONS[agent.type]}
            </span>
            <div>
               <h2>{agent.name}</h2>
               <span className="muted small">
                  {ENGINES[agent.type]}
                  {agent.type === "codex" && " · does not run yet"}
               </span>
            </div>
         </header>
         <About text={agent.description} />
         <TaskList title="Working on" tasks={assigned} running />
         <TaskList title="Answered, waiting for you" tasks={answered} />
         {assigned.length === 0 && answered.length === 0 && (
            <p className="muted small">Nothing on its plate.</p>
         )}
      </article>
   );
}

function TaskList({ title, tasks, running }: { title: string; tasks: Task[]; running?: boolean }) {
   if (tasks.length === 0) return null;
   return (
      <section>
         <h3 className="muted small">{title}</h3>
         <ul className="agent-tasks">
            {tasks.map((task) => (
               <li key={task.id}>
                  <a href={href.task(task.id)}>
                     <span className="stub">{task.id}</span> {task.title}
                  </a>
                  {running && task.activeRun && (
                     <span className="pill running">
                        working · {age(task.activeRun.at, new Date())}
                     </span>
                  )}
               </li>
            ))}
         </ul>
      </section>
   );
}

function About({ text }: { text: string }) {
   const box = useRef<HTMLParagraphElement>(null);
   const [open, setOpen] = useState(false);
   const [clipped, setClipped] = useState(false);
   const summary = agentSummary(text);
   useLayoutEffect(() => {
      const el = box.current;
      if (el && !open) setClipped(el.scrollHeight > el.clientHeight || summary !== text.trim());
   }, [open, summary, text]);
   return (
      <div className="agent-about">
         <p ref={box} className={open ? undefined : "clamp"}>
            {open ? text : summary}
         </p>
         {clipped && (
            <button className="quiet" onClick={() => setOpen(!open)}>
               {open ? "Less" : "More"}
            </button>
         )}
      </div>
   );
}
