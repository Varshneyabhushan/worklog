import pino from "pino";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startTodaySnapshotWorker } from "../../src/adapters/workers/todaySnapshot";
import ChangeFeed from "../../src/integrations/ChangeFeed";
import WatchChangesUseCase from "../../src/useCases/watchChanges";
import type WriteTodaySnapshotUseCase from "../../src/useCases/writeTodaySnapshot";
import { FakeClock, IST, TASK, makeApp } from "../fakes/app";

const snapshot = (files: { written: Map<string, string> }) =>
   JSON.parse(files.written.get("/data/today.json") ?? "{}") as { backlogCount?: number };

describe("today snapshot worker", () => {
   afterEach(() => vi.useRealTimers());

   it("rewrites today.json shortly after a change, without waiting for the timer", async () => {
      vi.useFakeTimers();
      const { useCases, files } = makeApp();
      const stop = startTodaySnapshotWorker({
         watchChanges: useCases.watchChanges,
         writeTodaySnapshot: useCases.writeTodaySnapshot,
         logger: pino({ level: "silent" }),
         refreshMs: 3_600_000,
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(snapshot(files).backlogCount).toBe(0);

      await useCases.createTask.execute(TASK);
      await vi.advanceTimersByTimeAsync(300);
      expect(snapshot(files).backlogCount).toBe(1);
      stop();
   });

   it("does not rewrite today.json on a run's progress", async () => {
      vi.useFakeTimers();
      const changes = new ChangeFeed(() => {});
      const writeTodaySnapshot = { execute: vi.fn(async () => {}) };
      const stop = startTodaySnapshotWorker({
         watchChanges: new WatchChangesUseCase({
            clock: new FakeClock(new Date()),
            timeZone: IST,
            changes,
         }),
         writeTodaySnapshot: writeTodaySnapshot as unknown as WriteTodaySnapshotUseCase,
         logger: pino({ level: "silent" }),
         refreshMs: 3_600_000,
      });
      await vi.advanceTimersByTimeAsync(0);
      changes.publish({ kind: "run", id: "W-1" });
      await vi.advanceTimersByTimeAsync(300);
      expect(writeTodaySnapshot.execute).toHaveBeenCalledTimes(1);
      stop();
   });
});
