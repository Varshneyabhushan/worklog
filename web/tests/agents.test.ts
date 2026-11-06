import { describe, expect, it } from "vitest";
import { agentSummary, agentWork } from "../src/web/agents";
import type { Agent, Task } from "../src/shared/types";

const AGENT: Agent = { type: "claude", name: "fde-investigator", description: "", color: "cyan" };
const SELF = { type: "user" as const, name: "self" };

const task = (id: string, extra: Partial<Task>): Task =>
   ({ id, isInReview: false, assignee: SELF, lastRunAgent: null, ...extra }) as Task;

describe("agents", () => {
   it("summarises a description up to its examples", () => {
      expect(agentSummary("Turns notes into documents. Examples: <example>…</example>")).toBe(
         "Turns notes into documents.",
      );
      expect(agentSummary("First paragraph.\n\nSecond.")).toBe("First paragraph.");
   });

   it("splits an agent's open tasks into assigned and answered", () => {
      const open = [
         task("W-1", { assignee: AGENT }),
         task("W-2", { isInReview: true, lastRunAgent: AGENT }),
         task("W-3", { isInReview: true, lastRunAgent: { ...AGENT, name: "other" } }),
      ];
      const work = agentWork(AGENT, open);
      expect(work.assigned.map((t) => t.id)).toEqual(["W-1"]);
      expect(work.answered.map((t) => t.id)).toEqual(["W-2"]);
   });
});
