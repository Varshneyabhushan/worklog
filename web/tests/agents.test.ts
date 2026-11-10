import { describe, expect, it } from "vitest";
import {
   agentSummary,
   agentWork,
   completeMention,
   mentionAt,
   mentionMatches,
   mentionRef,
   planProgress,
} from "../src/web/agents";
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

   it("finds the mention being typed before the caret", () => {
      expect(mentionAt("Ask @fde-in", 11)).toEqual({ start: 4, query: "fde-in" });
      expect(mentionAt("@", 1)).toEqual({ start: 0, query: "" });
      expect(mentionAt("@claude/f", 9)).toEqual({ start: 0, query: "claude/f" });
      expect(mentionAt("mail a@b", 8)).toBeNull();
      expect(mentionAt("@fde done", 9)).toBeNull();
   });

   it("ranks agents whose name starts with the query first", () => {
      const reviewer = { ...AGENT, name: "fde-reviewer" };
      const helper = { ...AGENT, name: "rev-helper" };
      const names = (query: string) =>
         mentionMatches([reviewer, helper, AGENT], query).map((a) => a.name);
      expect(names("rev")).toEqual(["rev-helper", "fde-reviewer"]);
      expect(names("claude/fde-i")).toEqual(["fde-investigator"]);
      expect(names("")).toHaveLength(3);
   });

   it("completes the mention at the caret, typed out in full when names clash", () => {
      const codex = { ...AGENT, type: "codex" as const };
      expect(mentionRef(AGENT, [AGENT])).toBe("fde-investigator");
      expect(mentionRef(AGENT, [AGENT, codex])).toBe("claude/fde-investigator");
      expect(
         completeMention("Ask @fde look", { start: 4, query: "fde" }, 8, "fde-investigator"),
      ).toEqual({
         text: "Ask @fde-investigator look",
         caret: 22,
      });
   });
});

describe("plan progress", () => {
   const item = (status: "pending" | "in_progress" | "completed") => ({
      subject: "Read FDE-450",
      activeForm: null,
      status,
   });

   it("is nothing without a plan", () => {
      expect(planProgress([])).toBeNull();
   });

   it("counts the completed items of all", () => {
      expect(
         planProgress([item("completed"), item("completed"), item("in_progress"), item("pending")]),
      ).toBe("plan 2 of 4");
   });
});
