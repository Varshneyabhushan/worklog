import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LiveRuns from "../../src/integrations/LiveRuns";

const AGENT = { type: "claude" as const, name: "fde-ticket-triage" };
const AT = new Date("2026-11-10T13:32:00Z");
const action = (text: string) => ({ kind: "action" as const, text });

describe("live runs", () => {
   beforeEach(() => vi.useFakeTimers());
   afterEach(() => vi.useRealTimers());

   it("holds the last <limit> steps", () => {
      const live = new LiveRuns(5, () => {});
      live.start("W-1", AGENT, AT);
      for (let n = 1; n <= 8; n++) live.apply("W-1", action(`a${n}`), AT);
      expect(live.get("W-1")?.steps).toHaveLength(5);
   });

   it("notifies once per interval, after the burst", () => {
      const notify = vi.fn();
      const live = new LiveRuns(5, notify);
      live.start("W-1", AGENT, AT);
      live.apply("W-1", action("a"), AT);
      vi.advanceTimersByTime(50);
      live.apply("W-1", action("b"), AT);
      live.apply("W-1", action("c"), AT);
      expect(notify).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(notify).toHaveBeenCalledTimes(1);
      expect(notify).toHaveBeenCalledWith("W-1");
      live.apply("W-1", action("d"), AT);
      vi.advanceTimersByTime(1000);
      expect(notify).toHaveBeenCalledTimes(2);
   });

   it("start replaces the previous turn", () => {
      const live = new LiveRuns(5, () => {});
      live.start("W-1", AGENT, AT);
      live.apply("W-1", action("a"), AT);
      live.apply("W-1", action("b"), AT);
      live.start("W-1", AGENT, AT);
      expect(live.get("W-1")?.steps).toEqual([]);
   });

   it("end drops the entry and its pending notify", () => {
      const notify = vi.fn();
      const live = new LiveRuns(5, notify);
      live.start("W-1", AGENT, AT);
      live.apply("W-1", action("a"), AT);
      live.end("W-1");
      vi.advanceTimersByTime(1000);
      expect(live.get("W-1")).toBeNull();
      expect(notify).not.toHaveBeenCalled();
   });

   it("ignores progress for a task it is not tracking", () => {
      const notify = vi.fn();
      const live = new LiveRuns(5, notify);
      live.apply("W-1", action("a"), AT);
      vi.advanceTimersByTime(1000);
      expect(live.get("W-1")).toBeNull();
      expect(notify).not.toHaveBeenCalled();
   });

   describe("stopping", () => {
      const SELF = { type: "user" as const, name: "self" };

      it("cancel aborts the run's signal and records who", () => {
         const live = new LiveRuns(5, () => {});
         const signal = live.start("W-1", AGENT, AT);
         void live.cancel("W-1", SELF);
         expect(signal.aborted).toBe(true);
         expect(live.cancelledBy("W-1")).toEqual(SELF);
      });

      it("cancel resolves once the run settles", async () => {
         const live = new LiveRuns(5, () => {});
         live.start("W-1", AGENT, AT);
         let settled = false;
         const waiting = live.cancel("W-1", SELF)!.then(() => (settled = true));
         await Promise.resolve();
         expect(settled).toBe(false);
         live.settle("W-1");
         await waiting;
         expect(settled).toBe(true);
      });

      it("two cancels share one settle", async () => {
         const live = new LiveRuns(5, () => {});
         live.start("W-1", AGENT, AT);
         const first = live.cancel("W-1", SELF);
         const second = live.cancel("W-1", SELF);
         live.settle("W-1");
         await expect(Promise.all([first, second])).resolves.toEqual([undefined, undefined]);
      });

      it("cancel of an untracked task is null", () => {
         expect(new LiveRuns(5, () => {}).cancel("W-1", SELF)).toBeNull();
      });

      it("settle forgets the run", () => {
         const live = new LiveRuns(5, () => {});
         live.start("W-1", AGENT, AT);
         void live.cancel("W-1", SELF);
         live.settle("W-1");
         expect(live.cancelledBy("W-1")).toBeNull();
         expect(live.cancel("W-1", SELF)).toBeNull();
      });

      it("end clears progress but keeps the switch", () => {
         const live = new LiveRuns(5, () => {});
         const signal = live.start("W-1", AGENT, AT);
         live.end("W-1");
         expect(live.get("W-1")).toBeNull();
         expect(live.cancel("W-1", SELF)).not.toBeNull();
         expect(signal.aborted).toBe(true);
      });
   });
});
