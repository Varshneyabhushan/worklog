import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/web/api";
import { cancelQuestion, cancelThenRetry } from "../src/web/useRunGuard";

describe("cancel question", () => {
   it("names the agent that stops and who takes over", () => {
      expect(cancelQuestion("fde-ticket-triage", "discussion-to-document")).toBe(
         "fde-ticket-triage is still running. Do you want to cancel it and reassign this to discussion-to-document?",
      );
   });

   it("asks about posting when nobody is named", () => {
      expect(cancelQuestion("fde-ticket-triage", null)).toBe(
         "fde-ticket-triage is still running. Do you want to cancel it and post this?",
      );
   });
});

describe("cancel then retry", () => {
   it("makes the change when the run ended while the dialog was open", async () => {
      const change = vi.fn(async () => "done");
      const cancel = () =>
         Promise.reject(new ApiError("TASK_RUN_CONFLICT", "W-1 has no run going"));
      await cancelThenRetry(cancel, change);
      expect(change).toHaveBeenCalledOnce();
   });

   it("stops when cancelling fails for another reason", async () => {
      const change = vi.fn(async () => "done");
      const cancel = () => Promise.reject(new ApiError("TASK_NOT_FOUND", "no W-1"));
      await expect(cancelThenRetry(cancel, change)).rejects.toThrow("no W-1");
      expect(change).not.toHaveBeenCalled();
   });
});
