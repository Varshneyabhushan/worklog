import { describe, expect, it } from "vitest";
import { describeEvent, runFacts, timeline } from "../src/web/history";
import type { TaskEvent } from "../src/shared/types";

const event = (data: TaskEvent["data"], extra: Partial<TaskEvent> = {}): TaskEvent => ({
   id: 1,
   at: "2026-11-03T05:00:00.000Z",
   by: { type: "user", name: "self" },
   reverts: null,
   isReopen: false,
   data,
   ...extra,
});

describe("history", () => {
   it("names the assignee, not the object", () => {
      const to = { type: "claude", name: "fde-investigator" };
      const data = {
         kind: "field_changed",
         field: "assignee",
         from: { type: "user", name: "self" },
         to,
      };
      expect(describeEvent(event(data))).toBe("assignee: you to fde-investigator");
   });

   it("says who cancelled a run", () => {
      const run = (cancelledBy: unknown) =>
         describeEvent(event({ kind: "run_finished", outcome: "cancelled", cancelledBy }));
      expect(run({ type: "user", name: "self" })).toBe("stopped: cancelled by you");
      expect(run({ type: "claude", name: "planner" })).toBe("stopped: cancelled by planner");
      expect(run(null)).toBe("stopped: cancelled");
   });

   it("says how far a cancelled run got", () => {
      const run = (toolCalls: unknown) =>
         describeEvent(event({ kind: "run_finished", outcome: "cancelled", toolCalls }));
      expect(run(1)).toBe("stopped: cancelled after 1 tool call");
      expect(run(7)).toBe("stopped: cancelled after 7 tool calls");
      expect(run(null)).toBe("stopped: cancelled");
   });

   it("describes an agent's run", () => {
      expect(describeEvent(event({ kind: "run_started" }))).toBe("started working on it");
      expect(describeEvent(event({ kind: "run_finished", outcome: "answered" }))).toBe("answered");
      expect(describeEvent(event({ kind: "run_finished", outcome: "failed" }))).toBe(
         "stopped: the run failed",
      );
   });

   it("describes status and field changes", () => {
      expect(describeEvent(event({ kind: "status_changed", from: "picked", to: "done" }))).toBe(
         "moved: Picked to Done",
      );
      expect(
         describeEvent(
            event({ kind: "status_changed", from: "done", to: "picked" }, { isReopen: true }),
         ),
      ).toBe("reopened: Done to Picked");
      expect(
         describeEvent(
            event({ kind: "field_changed", field: "blockedOn", from: null, to: "Rohit" }),
         ),
      ).toBe("waiting on Rohit");
      expect(
         describeEvent(
            event(
               { kind: "field_changed", field: "priority", from: "normal", to: "high" },
               { reverts: 4 },
            ),
         ),
      ).toBe("undid a change: priority: normal to high");
      expect(
         describeEvent(event({ kind: "update_kind_changed", updateId: 7, to: "comment" })),
      ).toBe("turned an update into a comment");
   });

   it("shows an update once, as the update itself", () => {
      const entries = timeline(
         [
            event({ kind: "created", status: "picked" }),
            event({ kind: "update_added", updateId: 7 }),
         ],
         [
            {
               id: 7,
               taskId: "W-1",
               body: "done the thing",
               by: { type: "user", name: "self" },
               at: "2026-11-03T06:00:00.000Z",
               kind: "update",
            },
         ],
      );
      expect(entries.map((entry) => entry.kind)).toEqual(["event", "update"]);
   });

   it("puts a run's facts on the comment it posted", () => {
      const agent = { type: "claude", name: "fde-ticket-triage" } as const;
      const finished = event(
         {
            kind: "run_finished",
            outcome: "answered",
            sessionId: "s-1",
            durationMs: 252_000,
            costUsd: 0.428,
            refusedTools: ["Bash"],
            updateId: 7,
         },
         { by: agent },
      );
      expect(runFacts(finished)).toEqual({
         lines: ["claude/fde-ticket-triage · 4m 12s · $0.43", "Refused without asking: Bash"],
         resume: "claude --resume s-1",
      });

      const comment = {
         id: 7,
         taskId: "W-1",
         body: "answer",
         by: agent,
         at: "2026-11-03T06:00:00.000Z",
         kind: "comment" as const,
      };
      const [entry] = timeline([finished], [comment]).filter((e) => e.kind === "update");
      expect(entry).toMatchObject({ run: runFacts(finished) });
   });
});
