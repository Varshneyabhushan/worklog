import { describe, expect, it } from "vitest";
import { ActorInvariantError, ROUTINE, SELF, type Actor } from "../../src/entities/actor";
import { assertValidActor } from "../../src/entities/actor/validation";

describe("actor invariants", () => {
   it.each<Actor>([
      SELF,
      ROUTINE,
      { type: "claude", name: "fde-investigator" },
      { type: "codex", name: "pr_explorer" },
   ])("accepts $type/$name", (who) => {
      expect(() => assertValidActor(who)).not.toThrow();
   });

   it.each([
      ["a user other than self", { type: "user", name: "priyanka" }],
      ["a system other than routine", { type: "system", name: "cron" }],
      ["an agent name with spaces", { type: "claude", name: "Claude Code" }],
      ["an unknown type", { type: "gemini", name: "helper" }],
   ])("rejects %s", (_name, who) => {
      expect(() => assertValidActor(who as Actor)).toThrow(ActorInvariantError);
   });
});
