import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { age, localDate, localTime } from "../../shared/format";
import { Markdown } from "../../shared/markdown";
import { clockOf, countdown, freeFrom, meetingState, timelineHours } from "../../shared/schedule";
import { TaskCard } from "../../shared/TaskCard";
import type { Meeting, Task, Today as TodayData } from "../../shared/types";
import { useNow } from "../../shared/useNow";
import { api } from "../api";
import { href } from "../router";
import { planToday, soFar } from "../todayPlan";
import { useTaskMoves } from "../useTaskMoves";

export function Today() {
   const today = useQuery({ queryKey: ["today"], queryFn: api.today });
   const { perform, dialog } = useTaskMoves();
   const now = useNow(30_000);

   if (today.isPending) return <p className="muted">Loading today…</p>;
   if (!today.data) return null;

   const { needsYou, workNow, waiting } = planToday(today.data);
   const date = today.data.date;
   const card = (task: Task, actions?: ReactNode) => (
      <TaskCard
         key={task.id}
         task={task}
         today={date}
         now={now}
         showGroup
         focus
         title={<a href={href.task(task.id)}>{task.title}</a>}
      >
         {actions}
      </TaskCard>
   );

   return (
      <div className="today-page">
         <div className="today-tasks">
            {needsYou.length + workNow.length + waiting.length === 0 && (
               <p className="muted">
                  Nothing picked. <a href={href.tasks()}>Pick something from Tasks.</a>
               </p>
            )}
            <Section title="Needs you" count={needsYou.length}>
               <div className="stack">
                  {needsYou.map((task) =>
                     card(
                        task,
                        <div className="row">
                           <button className="primary" onClick={() => perform(task, "done")}>
                              Mark done
                           </button>
                           <button onClick={() => perform(task, "picked")}>Send back</button>
                        </div>,
                     ),
                  )}
               </div>
            </Section>
            <Section title="Work on now" count={workNow.length}>
               <div className="stack">{workNow.map((task) => card(task))}</div>
            </Section>
            <Section title="Waiting on others" count={waiting.length}>
               <ul className="today-waiting">
                  {waiting.map((task) => (
                     <li key={task.id}>
                        <span className="stub">{task.id}</span>
                        <a className="today-waiting-title" href={href.task(task.id)}>
                           {task.title}
                        </a>
                        {task.blockedOn && (
                           <span className="today-waits-on" title={task.blockedOn}>
                              {task.blockedOn}
                           </span>
                        )}
                        {task.waitingSince && (
                           <span className="today-waiting-age">{age(task.waitingSince, now)}</span>
                        )}
                     </li>
                  ))}
               </ul>
            </Section>
         </div>
         <aside className="today-rail">
            <Schedule today={today.data} now={now} />
            <SoFar today={today.data} />
         </aside>
         {dialog}
      </div>
   );
}

function Section({
   title,
   count,
   children,
}: {
   title: string;
   count: number;
   children: ReactNode;
}) {
   if (count === 0) return null;
   return (
      <section className="today-section">
         <h2>
            {title} <span className="count">{count}</span>
         </h2>
         {children}
      </section>
   );
}

function Schedule({ today, now }: { today: TodayData; now: Date }) {
   const meetings = today.schedule.map(({ meeting }) => meeting);
   if (meetings.length === 0) return null;
   const { timeZone } = today;
   const hours = timelineHours(meetings, timeZone);
   const clock = clockOf(now.toISOString(), timeZone);
   const isToday = localDate(now.toISOString(), timeZone) === today.date;
   const free = freeFrom(meetings, timeZone, now);
   const next = meetings.find(
      (meeting) => !meeting.cancelled && meetingState(meeting, now) === "upcoming",
   );

   return (
      <section className="today-panel schedule">
         <h2>
            Schedule <span className="count">{meetings.length}</span>
         </h2>
         <ol className="today-slots">
            {hours.map((hour) => (
               <li key={hour} className="today-slot">
                  <span className="hour">{String(hour).padStart(2, "0")}:00</span>
                  <div className="today-slot-meetings">
                     {meetings
                        .filter((meeting) => clockOf(meeting.startsAt, timeZone).hour === hour)
                        .map((meeting) => (
                           <MeetingSlot
                              key={meeting.id}
                              meeting={meeting}
                              next={meeting === next}
                              now={now}
                              timeZone={timeZone}
                           />
                        ))}
                  </div>
                  {isToday && clock.hour === hour && (
                     <span
                        className="today-now-line"
                        style={{ top: `${(clock.minute / 60) * 100}%` }}
                        title={`now ${localTime(now.toISOString(), timeZone)}`}
                     >
                        <span className="visually-hidden">
                           now {localTime(now.toISOString(), timeZone)}
                        </span>
                     </span>
                  )}
               </li>
            ))}
         </ol>
         {free && <p className="today-free">Free after {free}</p>}
      </section>
   );
}

function MeetingSlot({
   meeting,
   next,
   now,
   timeZone,
}: {
   meeting: Meeting;
   next: boolean;
   now: Date;
   timeZone: string;
}) {
   const state = meetingState(meeting, now);
   return (
      <div className={`today-meeting ${state}${meeting.cancelled ? " cancelled" : ""}`}>
         <time dateTime={meeting.startsAt}>{localTime(meeting.startsAt, timeZone)}</time>{" "}
         {meeting.title}
         {!meeting.cancelled && state === "in_progress" && <span className="when">now</span>}
         {!meeting.cancelled && state === "upcoming" && (
            <span className={next ? "when next" : "when"}>{countdown(meeting.startsAt, now)}</span>
         )}
         {meeting.joinUrl && !meeting.cancelled && (
            <a href={meeting.joinUrl} target="_blank" rel="noreferrer">
               Join
            </a>
         )}
      </div>
   );
}

function SoFar({ today }: { today: TodayData }) {
   const summary = soFar(today);
   return (
      <section className="today-panel so-far">
         <h2>So far today</h2>
         {summary.entries.length === 0 ? (
            <p className="muted">Nothing done or updated yet.</p>
         ) : (
            <>
               <p className="today-tally">
                  <span>
                     <b>{summary.done}</b> done
                  </span>
                  <span>
                     <b>{summary.updates}</b> {summary.updates === 1 ? "update" : "updates"}
                  </span>
               </p>
               <ul className="today-log">
                  {summary.entries.map(({ task, done, updates }) => (
                     <li key={task.id} className={done ? "done" : undefined}>
                        <div className="today-log-head">
                           <span className="mark">{done ? "✓" : "•"}</span>
                           <a href={href.task(task.id)}>{task.title}</a>
                           <span className="stub">{task.id}</span>
                        </div>
                        {updates.length > 0 && (
                           <Markdown
                              className="clamp"
                              text={updates.map((update) => update.body).join("\n\n")}
                           />
                        )}
                     </li>
                  ))}
               </ul>
            </>
         )}
      </section>
   );
}
