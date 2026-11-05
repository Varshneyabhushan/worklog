import { useEffect, useState } from "react";
import { localTime } from "../shared/format";
import { countdown, meetingState } from "../shared/schedule";
import type { Today } from "../shared/types";

/** Today's meetings as one line under the date, kept current without a refetch. */
export function Agenda({ today }: { today: Today }) {
   const now = useNow(30_000);
   const meetings = today.schedule.map(({ meeting }) => meeting);
   if (meetings.length === 0) return null;

   const next = meetings.find(
      (meeting) => !meeting.cancelled && meetingState(meeting, now) === "upcoming",
   );

   return (
      <ul className="agenda" aria-label="Today's meetings">
         {meetings.map((meeting) => {
            const state = meetingState(meeting, now);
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
                  {meeting === next && (
                     <span className="when">{countdown(meeting.startsAt, now)}</span>
                  )}
                  {meeting.joinUrl && !meeting.cancelled && (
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

function useNow(every: number): Date {
   const [now, setNow] = useState(() => new Date());
   useEffect(() => {
      const timer = setInterval(() => setNow(new Date()), every);
      return () => clearInterval(timer);
   }, [every]);
   return now;
}
