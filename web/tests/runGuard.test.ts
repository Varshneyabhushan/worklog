import { describe, expect, it } from "vitest";
import { cancelQuestion } from "../src/web/useRunGuard";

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
