import pino from "pino";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startAgentRunner } from "../../src/adapters/workers/agentRunner";
import { INVESTIGATOR, TASK, makeApp } from "../fakes/app";

const AGENT = { type: INVESTIGATOR.type, name: INVESTIGATOR.name };

describe("agent runner worker", () => {
   afterEach(() => vi.useRealTimers());

   it("runs the agent once when a task is assigned to it", async () => {
      vi.useFakeTimers();
      const { useCases, claude } = makeApp();
      const stop = startAgentRunner({ ...useCases, logger: pino({ level: "silent" }) });

      const task = await useCases.createTask.execute(TASK);
      await useCases.editTask.execute({ id: task.id, assignee: AGENT });
      await vi.advanceTimersByTimeAsync(1_000);

      expect(claude.requests.map((request) => request.taskId)).toEqual([task.id]);
      const { task: after } = await useCases.getTask.execute({ id: task.id });
      expect(after.status).toBe("in_review");
      stop();
   });

   it("closes the runs left open by the last stop before starting new ones", async () => {
      vi.useFakeTimers();
      const { useCases, claude } = makeApp();
      const task = await useCases.createTask.execute({ ...TASK, assignee: AGENT });
      claude.run = () => new Promise(() => {});
      void useCases.runAgent.execute({ id: task.id });

      const stop = startAgentRunner({ ...useCases, logger: pino({ level: "silent" }) });
      await vi.advanceTimersByTimeAsync(1_000);

      const { task: after } = await useCases.getTask.execute({ id: task.id });
      expect(after.activeRun).toBeNull();
      expect(after.events.at(-2)?.data).toMatchObject({ outcome: "interrupted" });
      stop();
   });
});
