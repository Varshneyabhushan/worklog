import { describe, expect, it } from "vitest";
import { countdown, freeFrom, meetingState, timelineHours } from "../src/shared/schedule";
import type { Meeting } from "../src/shared/types";

const m = (startsAt: string, endsAt: string | null = null, cancelled = false) =>
   ({ id: 1, title: "x", joinUrl: null, startsAt, endsAt, cancelled }) as Meeting;
const tz = "Asia/Kolkata";

describe("schedule", () => {
   it("states follow the service's rule", () => {
      const now = new Date("2026-11-05T08:40:00Z");
      expect(meetingState(m("2026-11-05T08:30:00Z"), now)).toBe("over");
      expect(meetingState(m("2026-11-05T08:30:00Z", "2026-11-05T09:00:00Z"), now)).toBe(
         "in_progress",
      );
      expect(meetingState(m("2026-11-05T09:30:00Z"), now)).toBe("upcoming");
   });

   it("counts down", () => {
      const now = new Date("2026-11-05T08:05:00Z");
      expect(countdown("2026-11-05T08:30:00Z", now)).toBe("in 25m");
      expect(countdown("2026-11-05T10:05:00Z", now)).toBe("in 2h");
      expect(countdown("2026-11-05T10:20:00Z", now)).toBe("in 2h 15m");
   });

   it("covers early, late and endless meetings", () => {
      expect(timelineHours([m("2026-11-05T08:30:00Z"), m("2026-11-05T09:30:00Z")], tz)).toEqual([
         13, 14, 15, 16,
      ]);
      expect(timelineHours([m("2026-11-05T01:30:00Z", "2026-11-05T02:30:00Z")], tz)).toEqual([
         6, 7, 8, 9,
      ]);
      expect(timelineHours([], tz)).toEqual([]);
   });

   it("stops a timeline at midnight and survives a backwards end", () => {
      expect(timelineHours([m("2026-11-05T18:00:00Z", "2026-11-05T19:00:00Z")], tz)).toEqual([
         22, 23,
      ]);
      const backwards = timelineHours([m("2026-11-05T09:30:00Z", "2026-11-05T08:30:00Z")], tz);
      expect(backwards[0]).toBe(14);
      expect(backwards.length).toBeGreaterThan(0);
   });

   it("says when the day is free, until it is", () => {
      const meetings = [
         m("2026-11-05T08:30:00Z"),
         m("2026-11-05T09:30:00Z", "2026-11-05T10:00:00Z"),
      ];
      expect(freeFrom(meetings, tz, new Date("2026-11-05T09:00:00Z"))).toBe("15:30");
      expect(freeFrom(meetings, tz, new Date("2026-11-05T10:01:00Z"))).toBeNull();
      expect(
         freeFrom([m("2026-11-05T09:30:00Z", null, true)], tz, new Date("2026-11-05T09:00:00Z")),
      ).toBeNull();
   });
});
