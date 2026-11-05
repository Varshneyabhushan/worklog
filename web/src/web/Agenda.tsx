import { useEffect, useState } from "react";
import { localTime } from "../shared/format";
import type { Meeting, Today } from "../shared/types";

const MINUTE = 60_000;

/** Today's meetings as one line under the date, kept current without a refetch. */
export function Agenda({ today }: { today: Today }) {
   const now = useNow(30_000);
   const meetings = today.schedule.map(({ meeting }) => meeting);
   if (meetings.length === 0) return null;

   const next = meetings.find(
      (meeting) => !meeting.cancelled && stateOf(meeting, now) === "upcoming",
   );

   return (
      <ul className="agenda" aria-label="Today's meetings">
         {meetings.map((meeting) => {
            const state = stateOf(meeting, now);
            return (
               <li
                  key={meeting.id}
                  className={`${state}${meeting.cancelled ? " cancelled" : ""}`}
                  title={
                     meeting.endsAt
                        ? `until ${localTime(meeting.endsAt, today.timeZone)}`
                        : undefined
                  }
               >
                  <time dateTime={meeting.startsAt}>
                     {localTime(meeting.startsAt, today.timeZone)}
                  </time>{" "}
                  {meeting.title}
                  {state === "in_progress" && <span className="when">now</span>}
                  {meeting === next && <span className="when">{countdown(meeting, now)}</span>}
                  {meeting.joinUrl && state !== "over" && !meeting.cancelled && (
                     <a href={meeting.joinUrl} target="_blank" rel="noreferrer">
                        Join
                     </a>
                  )}
               </li>
            );
         })}
      </ul>
   );
}

/** Mirrors the service's rule: a meeting with no end is over once it starts. */
function stateOf(meeting: Meeting, now: Date): "upcoming" | "in_progress" | "over" {
   const start = new Date(meeting.startsAt);
   const end = meeting.endsAt ? new Date(meeting.endsAt) : start;
   if (now >= end) return "over";
   return now >= start ? "in_progress" : "upcoming";
}

function countdown(meeting: Meeting, now: Date): string {
   const minutes = Math.ceil((new Date(meeting.startsAt).getTime() - now.getTime()) / MINUTE);
   if (minutes < 60) return `in ${minutes}m`;
   const hours = Math.floor(minutes / 60);
   return minutes % 60 === 0 ? `in ${hours}h` : `in ${hours}h ${minutes % 60}m`;
}

function useNow(every: number): Date {
   const [now, setNow] = useState(() => new Date());
   useEffect(() => {
      const timer = setInterval(() => setNow(new Date()), every);
      return () => clearInterval(timer);
   }, [every]);
   return now;
}
