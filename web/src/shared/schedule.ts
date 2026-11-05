import { localDate, localTime } from "./format";
import type { Meeting } from "./types";

const MINUTE = 60_000;

export type MeetingState = "upcoming" | "in_progress" | "over";

/** Mirrors the service's rule: a meeting with no end is over once it starts. */
export function meetingState(meeting: Meeting, now: Date): MeetingState {
   const start = new Date(meeting.startsAt);
   const end = meeting.endsAt ? new Date(meeting.endsAt) : start;
   if (now >= end) return "over";
   return now >= start ? "in_progress" : "upcoming";
}

export function countdown(startsAt: string, now: Date): string {
   const minutes = Math.ceil((new Date(startsAt).getTime() - now.getTime()) / MINUTE);
   if (minutes < 60) return `in ${minutes}m`;
   const hours = Math.floor(minutes / 60);
   return minutes % 60 === 0 ? `in ${hours}h` : `in ${hours}h ${minutes % 60}m`;
}

export function timelineHours(meetings: Meeting[], timeZone: string): number[] {
   if (meetings.length === 0) return [];
   const first = Math.min(...meetings.map((meeting) => hourOf(meeting.startsAt, timeZone)));
   const last = Math.max(...meetings.map((meeting) => endHour(meeting, timeZone)));
   const from = Math.max(0, first - 1);
   const to = Math.min(23, last + 1);
   return Array.from({ length: to - from + 1 }, (_, index) => from + index);
}

/** "HH:MM" after the last non-cancelled meeting, or null when there is none. */
export function freeFrom(meetings: Meeting[], timeZone: string, now: Date): string | null {
   const ends = meetings
      .filter((meeting) => !meeting.cancelled)
      .map((meeting) => meeting.endsAt ?? meeting.startsAt);
   if (ends.length === 0) return null;
   const last = ends.reduce((a, b) => (new Date(a) < new Date(b) ? b : a));
   if (new Date(last) < now) return null;
   return localTime(last, timeZone);
}

function endHour(meeting: Meeting, timeZone: string): number {
   const { startsAt, endsAt } = meeting;
   if (endsAt === null) return hourOf(startsAt, timeZone);
   const leavesDay = localDate(endsAt, timeZone) > localDate(startsAt, timeZone);
   return leavesDay || endsAt < startsAt ? 23 : hourOf(endsAt, timeZone);
}

function hourOf(instant: string, timeZone: string): number {
   return clockOf(instant, timeZone).hour;
}

export function clockOf(instant: string, timeZone: string): { hour: number; minute: number } {
   const [hour, minute] = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
   })
      .format(new Date(instant))
      .split(":")
      .map(Number);
   return { hour, minute };
}
