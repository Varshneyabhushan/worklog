import { describe, expect, it } from "vitest";
import { SELF } from "../../src/entities/actor";
import { AgentRunFailedError } from "../../src/integrations/ClaudeCode";
import {
   InvalidDecideReviewInputError,
   NoAgentToReplyToError,
} from "../../src/useCases/decideReview/errors";
import { TaskNotRunnableError } from "../../src/useCases/runAgent/errors";
import { INVESTIGATOR, TASK, makeApp } from "../fakes/app";

const AGENT = { type: INVESTIGATOR.type, name: INVESTIGATOR.name };

async function assigned(app = makeApp()) {
   const task = await app.useCases.createTask.execute({
      ...TASK,
      status: "picked",
      assignee: AGENT,
      links: [{ kind: "ticket", url: "https://linear.app/acme/issue/FDE-12/fonts" }],
   });
   await app.useCases.addUpdate.execute({ taskId: task.id, body: "Customer says fonts are off." });
   return { ...app, id: task.id };
}

describe("agent runs", () => {
   it("lists a task assigned to a Claude agent as waiting for a run", async () => {
      const { useCases, id } = await assigned();
      await useCases.createTask.execute(TASK);
      expect(await useCases.listPendingRuns.execute()).toEqual([id]);
   });

   it("sends the task to the agent and posts its answer as the agent's comment", async () => {
      const { useCases, claude, id } = await assigned();
      const task = await useCases.runAgent.execute({ id });

      const [request] = claude.requests;
      expect(request).toMatchObject({ agent: "fde-investigator", taskId: id, resume: null });
      expect(request.prompt).toContain(`# ${TASK.title}`);
      expect(request.prompt).toContain("- ticket: https://linear.app/acme/issue/FDE-12/fonts");
      expect(request.prompt).toContain("the user · update\n\nCustomer says fonts are off.");

      const comment = (await useCases.getTask.execute({ id })).updates.at(-1)!;
      expect(comment).toMatchObject({ by: AGENT, kind: "comment" });
      expect(comment.body).toBe(
         [
            "The ticket is about the brand kit's fonts.",
            "",
            "---",
            "claude/fde-investigator · 4m 12s · $0.42",
            "Session s-1: claude --resume s-1",
         ].join("\n"),
      );

      expect(task.status).toBe("in_review");
      expect(task.assignee).toEqual(SELF);
      expect(task.activeRun).toBeNull();
      expect(task.events.map((event) => event.data.kind).slice(-5)).toEqual([
         "run_started",
         "update_added",
         "run_finished",
         "status_changed",
         "field_changed",
      ]);
      expect(task.events.slice(-4).every((event) => event.by.name === AGENT.name)).toBe(true);
      expect(await useCases.listPendingRuns.execute()).toEqual([]);
   });

   it("posts a failure, leaves the status and hands the task back", async () => {
      const { useCases, claude, id } = await assigned();
      claude.failure = new AgentRunFailedError("no answer within 30 minutes");
      const task = await useCases.runAgent.execute({ id });

      const comment = (await useCases.getTask.execute({ id })).updates.at(-1)!;
      expect(comment.body).toMatch(/^The run failed: no answer within 30 minutes\n\n---\n/);
      expect(task.status).toBe("picked");
      expect(task.assignee).toEqual(SELF);
      expect(task.events.find((e) => e.data.kind === "run_finished")?.data).toMatchObject({
         outcome: "failed",
         sessionId: null,
      });
   });

   it("treats an empty answer as a failure, and names the tools it was refused", async () => {
      const { useCases, claude, id } = await assigned();
      claude.reply = { ...claude.reply, answer: "  ", refusedTools: ["Bash"] };
      const task = await useCases.runAgent.execute({ id });

      const comment = (await useCases.getTask.execute({ id })).updates.at(-1)!;
      expect(comment.body).toContain("The run failed: the agent gave no answer");
      expect(comment.body).toContain("Refused without asking: Bash");
      expect(task.status).toBe("picked");
   });

   it("cuts an answer too long for one comment, keeping the footer", async () => {
      const { useCases, claude, id } = await assigned();
      claude.reply = { ...claude.reply, answer: "x".repeat(30_000) };
      await useCases.runAgent.execute({ id });

      const { body } = (await useCases.getTask.execute({ id })).updates.at(-1)!;
      expect(body.length).toBeLessThanOrEqual(20_000);
      expect(body).toContain("[…cut to fit; the whole answer is in the session]");
      expect(body).toContain("Session s-1");
   });

   it("leaves the assignee alone when the user took the task back during the run", async () => {
      const app = await assigned();
      const { useCases, claude, id } = app;
      const run = claude.run.bind(claude);
      claude.run = async (request) => {
         await useCases.editTask.execute({ id, assignee: "self" });
         return run(request);
      };
      const task = await useCases.runAgent.execute({ id });
      expect(task.events.at(-1)?.data).toMatchObject({ kind: "status_changed", to: "in_review" });
   });

   it("carries a conversation: a reply from review resumes the session with only what is new", async () => {
      const { useCases, claude, clock, id } = await assigned();
      clock.set("2026-11-03T05:00:00Z");
      await useCases.runAgent.execute({ id });

      clock.set("2026-11-03T06:00:00Z");
      const handed = await useCases.decideReview.execute({
         id,
         decision: "reply",
         comment: "It is the Pro plan; check the font license.",
      });
      expect(handed.status).toBe("picked");
      expect(handed.assignee).toEqual(AGENT);
      expect(await useCases.listPendingRuns.execute()).toEqual([id]);

      clock.set("2026-11-03T06:01:00Z");
      const task = await useCases.runAgent.execute({ id });
      const second = claude.requests[1];
      expect(second.resume).toBe("s-1");
      expect(second.prompt).toContain("It is the Pro plan; check the font license.");
      expect(second.prompt).not.toContain("Customer says fonts are off.");
      expect(second.prompt).not.toContain("The ticket is about the brand kit's fonts.");
      expect(task.events.filter((e) => e.data.kind === "run_started").at(-1)?.data).toEqual({
         kind: "run_started",
         resumes: "s-1",
      });
      expect(task.status).toBe("in_review");

      const reply = (await useCases.getTask.execute({ id })).updates.find((u) =>
         u.body.startsWith("It is the Pro plan"),
      );
      expect(reply).toMatchObject({ kind: "comment", by: SELF });
   });

   it("resumes the session when the task is assigned to the agent again", async () => {
      const { useCases, claude, clock, id } = await assigned();
      clock.set("2026-11-03T05:00:00Z");
      await useCases.runAgent.execute({ id });
      clock.set("2026-11-03T06:00:00Z");
      await useCases.decideReview.execute({ id, decision: "picked", comment: "Still open." });
      await useCases.editTask.execute({ id, assignee: AGENT });
      await useCases.runAgent.execute({ id });

      expect(claude.requests[1].resume).toBe("s-1");
      expect(claude.requests[1].prompt).toContain("Still open.");
   });

   it("refuses a reply without a comment, or with no agent to reply to", async () => {
      const { useCases } = makeApp();
      const task = await useCases.createTask.execute({ ...TASK, status: "picked" });
      await useCases.moveTask.execute({ id: task.id, status: "in_review" });
      await expect(
         useCases.decideReview.execute({ id: task.id, decision: "reply", comment: " " }),
      ).rejects.toThrow(InvalidDecideReviewInputError);
      await expect(
         useCases.decideReview.execute({ id: task.id, decision: "reply", comment: "Go on." }),
      ).rejects.toThrow(NoAgentToReplyToError);
   });

   it("refuses a task that is not assigned to a Claude agent", async () => {
      const { useCases } = makeApp();
      const task = await useCases.createTask.execute(TASK);
      await expect(useCases.runAgent.execute({ id: task.id })).rejects.toThrow(
         TaskNotRunnableError,
      );
   });

   it("closes a run the service left open, without sending the task to review", async () => {
      const { useCases, claude, id } = await assigned();
      claude.run = () => new Promise(() => {});
      void useCases.runAgent.execute({ id });
      await Promise.resolve();

      expect(await useCases.abandonRuns.execute()).toEqual([id]);
      const { task, updates } = await useCases.getTask.execute({ id });
      expect(updates.at(-1)?.body).toBe(
         "The run stopped when the worklog service did, before the agent answered.",
      );
      expect(task.status).toBe("picked");
      expect(task.assignee).toEqual(SELF);
      expect(task.activeRun).toBeNull();
   });
});
