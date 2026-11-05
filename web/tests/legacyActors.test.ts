import { describe, expect, it } from "vitest";
import { withLegacyActors } from "../src/shared/legacyActors";

describe("withLegacyActors", () => {
   it("turns actors back into strings", () => {
      const input = {
         assignee: { type: "claude", name: "fde" },
         events: [
            { by: { type: "user", name: "self" } },
            { by: { type: "system", name: "routine" } },
         ],
         updates: [{ by: { type: "codex", name: "reviewer" } }],
      };
      expect(withLegacyActors(input)).toEqual({
         assignee: "claude/fde",
         events: [{ by: "self" }, { by: "routine" }],
         updates: [{ by: "codex/reviewer" }],
      });
   });

   it("leaves other objects alone", () => {
      const input = {
         link: { kind: "pr", url: "https://x.test", label: "PR" },
         other: { type: "x", name: "y" },
         assignee: "claude/fde",
         none: null,
      };
      expect(withLegacyActors(input)).toEqual(input);
   });
});
