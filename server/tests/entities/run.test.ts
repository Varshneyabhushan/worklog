import { describe, expect, it } from "vitest";
import { applyProgress, type LiveRun } from "../../src/entities/run";

const AT = new Date("2026-11-10T13:32:00Z");

const fresh = (): LiveRun => ({
   agent: { type: "claude", name: "fde-ticket-triage" },
   startedAt: AT.toISOString(),
   plan: [],
   steps: [],
});

describe("live run window", () => {
   it("keeps only the last <limit> steps", () => {
      let run = fresh();
      for (let n = 1; n <= 7; n++)
         run = applyProgress(run, { kind: "action", text: `a${n}` }, AT, 5);
      expect(run.steps.map((step) => step.text)).toEqual(["a3", "a4", "a5", "a6", "a7"]);
   });

   it("replaces the plan wholesale", () => {
      const item = {
         subject: "Read FDE-450",
         activeForm: null,
         status: "pending" as const,
      };
      let run = applyProgress(fresh(), { kind: "plan", items: [item, item] }, AT, 5);
      run = applyProgress(run, { kind: "plan", items: [item] }, AT, 5);
      expect(run.plan).toHaveLength(1);
      expect(run.steps).toEqual([]);
   });

   it("caps step text", () => {
      const run = applyProgress(fresh(), { kind: "remark", text: "x".repeat(300) }, AT, 5);
      expect(run.steps[0].text).toHaveLength(200);
      expect(run.steps[0].text.endsWith("…")).toBe(true);
   });

   it("stamps steps with the time given", () => {
      const run = applyProgress(fresh(), { kind: "action", text: "Reading SKILL.md" }, AT, 5);
      expect(run.steps[0]).toEqual({
         at: AT.toISOString(),
         kind: "action",
         text: "Reading SKILL.md",
      });
   });

   it("does not mutate its input", () => {
      const run = fresh();
      applyProgress(run, { kind: "action", text: "Reading SKILL.md" }, AT, 5);
      expect(run.steps).toEqual([]);
   });

   it.each([0, -1])("keeps no steps with a limit of %i", (limit) => {
      const run = applyProgress(fresh(), { kind: "action", text: "a" }, AT, limit);
      expect(run.steps).toEqual([]);
   });
});
