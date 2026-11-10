import { afterEach, describe, expect, it, vi } from "vitest";
import { SELF } from "../../src/entities/actor";
import { AgentRunFailedError } from "../../src/integrations/ClaudeCode";
import type { AgentProgress } from "../../src/entities/run";
import { TaskRunConflictError, TaskRunGoingError } from "../../src/entities/task";
import type { AgentRunRequest } from "../../src/integrations/ClaudeCode";
import { cancelledText } from "../../src/useCases/shared/runs";
import { TaskNotFoundError } from "../../src/services/task/errors";
import {
   InvalidDecideReviewInputError,
   NoAgentToReplyToError,
} from "../../src/useCases/decideReview/errors";
import { AgentMentionConflictError, AgentMentionError } from "../../src/useCases/addUpdate/errors";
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

const bodies = async (app: Awaited<ReturnType<typeof assigned>>) =>
   (await app.useCases.getTask.execute({ id: app.id })).updates.map((update) => update.body);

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
      expect(comment.body).toBe("The ticket is about the brand kit's fonts.");
      expect(task.events.find((e) => e.data.kind === "run_finished")?.data).toEqual({
         kind: "run_finished",
         outcome: "answered",
         sessionId: "s-1",
         durationMs: 252_000,
         costUsd: 0.42,
         refusedTools: [],
         updateId: comment.id,
      });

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
      expect(comment.body).toBe("The run failed: no answer within 30 minutes");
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
      expect(comment.body).toBe("The run failed: the agent gave no answer");
      expect(task.events.find((e) => e.data.kind === "run_finished")?.data).toMatchObject({
         refusedTools: ["Bash"],
      });
      expect(task.status).toBe("picked");
   });

   it("cuts an answer too long for one comment", async () => {
      const { useCases, claude, id } = await assigned();
      claude.reply = { ...claude.reply, answer: "x".repeat(30_000) };
      await useCases.runAgent.execute({ id });

      const { body } = (await useCases.getTask.execute({ id })).updates.at(-1)!;
      expect(body.length).toBeLessThanOrEqual(20_000);
      expect(body).toMatch(/\[…cut to fit; the whole answer is in the session\]$/);
   });

   it("refuses taking the task back during the run, which still answers and hands it back", async () => {
      const { useCases, claude, id } = await assigned();
      let refusal: unknown = null;
      claude.midRun = async () => {
         refusal = await useCases.editTask
            .execute({ id, assignee: "self" })
            .catch((err: unknown) => err);
      };
      const task = await useCases.runAgent.execute({ id });
      expect(refusal).toBeInstanceOf(TaskRunGoingError);
      expect(task).toMatchObject({ status: "in_review", assignee: SELF });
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

   it("hands a task to the agent a comment mentions, which then sees the comment", async () => {
      const { useCases, claude } = makeApp();
      const { id } = await useCases.createTask.execute({ ...TASK, status: "picked" });
      await useCases.addUpdate.execute({
         taskId: id,
         kind: "comment",
         body: "@fde-investigator which brand kit is this? Ask @rohit if stuck.",
      });

      const { task } = await useCases.getTask.execute({ id });
      expect(task.assignee).toEqual(AGENT);
      expect(task.events.at(-1)).toMatchObject({ by: SELF, data: { field: "assignee" } });
      expect(await useCases.listPendingRuns.execute()).toEqual([id]);

      await useCases.runAgent.execute({ id });
      expect(claude.requests[0].prompt).toContain("@fde-investigator which brand kit is this?");
   });

   it("leaves mentions by routines, and @words that name no agent, alone", async () => {
      const { useCases } = makeApp();
      const { id } = await useCases.createTask.execute(TASK);
      await useCases.addUpdate.execute({ taskId: id, body: "@fde-investigator", by: "routine" });
      await useCases.addUpdate.execute({ taskId: id, body: "Pinged @rohit." });
      expect((await useCases.getTask.execute({ id })).task.assignee).toEqual(SELF);
   });

   it("refuses a mention of two agents, of an ambiguous name, on a closed task, or mid-run", async () => {
      const app = await assigned();
      const { useCases, agents, claude, id } = app;
      const post = (taskId: string, body: string) =>
         useCases.addUpdate.execute({ taskId, body, kind: "comment" });

      agents.agents = [...agents.agents, { ...INVESTIGATOR, name: "reviewer" }];
      await expect(post(id, "@fde-investigator or @reviewer")).rejects.toThrow(AgentMentionError);
      agents.agents = [...agents.agents, { ...INVESTIGATOR, type: "codex" }];
      await expect(post(id, "@fde-investigator")).rejects.toThrow(
         "write @claude/fde-investigator or @codex/fde-investigator",
      );

      claude.run = () => new Promise(() => {});
      void useCases.runAgent.execute({ id });
      await expect(post(id, "@claude/fde-investigator more")).rejects.toThrow(
         AgentMentionConflictError,
      );

      const closed = await useCases.logWork.execute({ ...TASK, update: "Done already." });
      await expect(post(closed.task.id, "@reviewer look")).rejects.toThrow("is closed");
   });

   it("refuses a mention of another agent mid-run, posting nothing", async () => {
      const app = await assigned();
      const { useCases, agents, claude, id } = app;
      agents.agents = [...agents.agents, { ...INVESTIGATOR, name: "reviewer" }];
      let refusal: unknown = null;
      claude.midRun = async () => {
         refusal = await useCases.addUpdate
            .execute({ taskId: id, body: "@reviewer look", kind: "comment" })
            .catch((err: unknown) => err);
      };
      await useCases.runAgent.execute({ id });
      expect(refusal).toBeInstanceOf(TaskRunGoingError);
      expect(await bodies(app)).not.toContain("@reviewer look");
   });

   it("refuses a reply while a mentioned agent works, posting nothing", async () => {
      const app = await assigned();
      const { useCases, claude, id } = app;
      await useCases.runAgent.execute({ id });
      await useCases.addUpdate.execute({
         taskId: id,
         body: "@fde-investigator again",
         kind: "comment",
      });
      let refusal: unknown = null;
      claude.midRun = async () => {
         refusal = await useCases.decideReview
            .execute({ id, decision: "reply", comment: "never mind" })
            .catch((err: unknown) => err);
      };
      await useCases.runAgent.execute({ id });
      expect(refusal).toBeInstanceOf(TaskRunGoingError);
      expect(await bodies(app)).not.toContain("never mind");
   });

   it("refuses undoing an assignee change while a run is going", async () => {
      const { useCases, claude } = makeApp();
      const { id } = await useCases.createTask.execute({ ...TASK, status: "picked" });
      await useCases.editTask.execute({ id, assignee: AGENT });
      let refusal: unknown = null;
      claude.midRun = async () => {
         refusal = await useCases.undoTaskChange.execute({ id }).catch((err: unknown) => err);
      };
      await useCases.runAgent.execute({ id });
      expect(refusal).toBeInstanceOf(TaskRunGoingError);
   });

   describe("live progress", () => {
      afterEach(() => vi.useRealTimers());

      it("shows a run's progress while it works", async () => {
         const { useCases, claude, id } = await assigned();
         claude.progress = [
            { kind: "action", text: "Reading SKILL.md" },
            {
               kind: "plan",
               items: [{ subject: "Read", activeForm: "Reading", status: "in_progress" }],
            },
         ];
         let seen: unknown = null;
         claude.midRun = async () => {
            seen = await useCases.getLiveRun.execute({ id });
         };
         await useCases.runAgent.execute({ id });
         expect(seen).toMatchObject({
            agent: AGENT,
            steps: [{ kind: "action", text: "Reading SKILL.md" }],
            plan: [{ subject: "Read", activeForm: "Reading", status: "in_progress" }],
         });
      });

      it("clears it when the run answers", async () => {
         const { useCases, claude, id } = await assigned();
         claude.progress = [{ kind: "action", text: "Reading SKILL.md" }];
         await useCases.runAgent.execute({ id });
         expect(await useCases.getLiveRun.execute({ id })).toBeNull();
      });

      it("clears it when the run fails", async () => {
         const { useCases, claude, id } = await assigned();
         claude.progress = [{ kind: "action", text: "Reading SKILL.md" }];
         claude.failure = new Error("boom");
         await useCases.runAgent.execute({ id });
         expect(await useCases.getLiveRun.execute({ id })).toBeNull();
      });

      it("announces progress as a run change", async () => {
         vi.useFakeTimers();
         const { useCases, claude, id } = await assigned();
         const changes: unknown[] = [];
         useCases.watchChanges.execute((change) => changes.push(change));
         claude.progress = [{ kind: "action", text: "Reading SKILL.md" }];
         claude.midRun = async () => {
            await vi.advanceTimersByTimeAsync(1000);
         };
         await useCases.runAgent.execute({ id });
         expect(changes).toContainEqual({ kind: "run", id });
      });

      it("clears it before announcing the finished task", async () => {
         const { useCases, claude, id } = await assigned();
         claude.progress = [{ kind: "action", text: "Reading SKILL.md" }];
         const live: unknown[] = [];
         let started = false;
         claude.midRun = () => {
            started = true;
         };
         useCases.watchChanges.execute((change) => {
            if (started && change.kind === "task") live.push(useCases.getLiveRun.execute({ id }));
         });
         await useCases.runAgent.execute({ id });
         expect(await Promise.all(live)).toEqual([null]);
      });

      it("returns null for a task with no run, and 404s an unknown task", async () => {
         const { useCases, id } = await assigned();
         expect(await useCases.getLiveRun.execute({ id })).toBeNull();
         await expect(useCases.getLiveRun.execute({ id: "W-999" })).rejects.toThrow(
            TaskNotFoundError,
         );
      });

      it("asks the agent to keep a plan, and a resumed agent to read it back", async () => {
         const { useCases, claude, clock, id } = await assigned();
         clock.set("2026-11-03T05:00:00Z");
         await useCases.runAgent.execute({ id });
         clock.set("2026-11-03T06:00:00Z");
         await useCases.decideReview.execute({ id, decision: "picked", comment: "Still open." });
         await useCases.editTask.execute({ id, assignee: AGENT });
         await useCases.runAgent.execute({ id });

         const PLAN =
            "For work with several steps, keep a task list with TaskCreate and TaskUpdate; the user watches it live on the task.";
         const RESUME =
            "Your task list from earlier turns is still there; call TaskList before carrying on.";
         expect(claude.requests[0].prompt).toContain(PLAN);
         expect(claude.requests[0].prompt).not.toContain(RESUME);
         expect(claude.requests[1].prompt).toContain(PLAN);
         expect(claude.requests[1].prompt).toContain(RESUME);
      });
   });

   describe("cancelling", () => {
      const untilAborted = (request: AgentRunRequest) =>
         new Promise<void>((resolve) =>
            request.signal!.addEventListener("abort", () => resolve(), { once: true }),
         );

      async function working(progress: AgentProgress[] = []) {
         const app = await assigned();
         app.claude.progress = progress;
         app.claude.midRun = untilAborted;
         const running = app.useCases.runAgent.execute({ id: app.id });
         await vi.waitFor(() => expect(app.claude.requests).toHaveLength(1));
         return { ...app, running };
      }

      const lastFinish = (task: { events: { data: { kind: string } }[] }) =>
         task.events.filter((event) => event.data.kind === "run_finished").at(-1)?.data;

      it("cancels a working run and hands the task back", async () => {
         const { useCases, running, id } = await working([
            { kind: "action", text: "Reading SKILL.md" },
            { kind: "action", text: "Query GCP logs" },
         ]);
         const task = await useCases.cancelRun.execute({ id });
         await running;
         const { updates } = await useCases.getTask.execute({ id });
         expect(updates.at(-1)?.body.startsWith("Run cancelled after 2 tool calls.")).toBe(true);
         expect(task).toMatchObject({ status: "picked", assignee: SELF });
         expect(lastFinish(task)).toMatchObject({ outcome: "cancelled", cancelledBy: SELF });
      });

      it("reassigns straight after cancelling", async () => {
         const { useCases, running, id } = await working();
         await useCases.cancelRun.execute({ id });
         await running;
         await expect(useCases.editTask.execute({ id, assignee: AGENT })).resolves.toMatchObject({
            assignee: AGENT,
         });
      });

      it("says only that it was cancelled when nothing ran", async () => {
         const { useCases, running, id } = await working();
         await useCases.cancelRun.execute({ id });
         await running;
         const { updates } = await useCases.getTask.execute({ id });
         expect(updates.at(-1)?.body.startsWith("Run cancelled.")).toBe(true);
      });

      it("lets an answer that came first stand", async () => {
         const { useCases, claude, id } = await assigned();
         claude.ignoreAbort = true;
         let cancelling: Promise<unknown> = Promise.resolve();
         claude.midRun = () => {
            cancelling = useCases.cancelRun.execute({ id });
         };
         await useCases.runAgent.execute({ id });
         const task = await useCases.getTask.execute({ id });
         await expect(cancelling).resolves.toBeTruthy();
         expect(task.task.status).toBe("in_review");
         expect(lastFinish(task.task)).toMatchObject({ outcome: "answered" });
      });

      it("closes the run once when cancelled twice", async () => {
         const { useCases, running, id } = await working();
         await Promise.all([
            useCases.cancelRun.execute({ id }),
            useCases.cancelRun.execute({ id }),
         ]);
         await running;
         const { task } = await useCases.getTask.execute({ id });
         expect(task.events.filter((event) => event.data.kind === "run_finished")).toHaveLength(1);
      });

      it("replies to the agent that answered, not one cancelled since", async () => {
         const { useCases, agents, claude, id } = await assigned();
         await useCases.runAgent.execute({ id });
         agents.agents = [...agents.agents, { ...INVESTIGATOR, name: "reviewer" }];
         await useCases.addUpdate.execute({ taskId: id, body: "@reviewer look", kind: "comment" });
         claude.midRun = untilAborted;
         const running = useCases.runAgent.execute({ id });
         await vi.waitFor(() => expect(claude.requests).toHaveLength(2));
         await useCases.cancelRun.execute({ id });
         await running;

         const task = await useCases.decideReview.execute({
            id,
            decision: "reply",
            comment: "go on",
         });
         expect(task.assignee).toEqual(AGENT);
      });

      it("refuses to cancel a task with no run", async () => {
         const { useCases, id } = await assigned();
         await expect(useCases.cancelRun.execute({ id })).rejects.toThrow(TaskRunConflictError);
      });

      it.each([
         [null, "Run cancelled."],
         [1, "Run cancelled after 1 tool call."],
         [7, "Run cancelled after 7 tool calls."],
      ])("words %s tool calls as %s", (calls, text) => {
         expect(cancelledText(calls)).toBe(text);
      });
   });
});
