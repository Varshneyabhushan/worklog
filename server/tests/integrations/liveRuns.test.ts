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
});
