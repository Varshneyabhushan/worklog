import { describe, expect, it } from "vitest";
import { ROUTINE } from "../../src/entities/actor";
import { UpdateInvariantError, mentionsIn } from "../../src/entities/update";
import { assertValidUpdate } from "../../src/entities/update/validation";
import { makeUpdate } from "../fakes/updates";

describe("update invariants", () => {
   it("accepts a valid update", () => {
      expect(() => assertValidUpdate(makeUpdate())).not.toThrow();
      expect(() => assertValidUpdate(makeUpdate({ by: ROUTINE }))).not.toThrow();
   });

   it.each([
      ["empty body", makeUpdate({ body: " " }), "body"],
      ["long body", makeUpdate({ body: "x".repeat(20_001) }), "body"],
   ])("rejects %s", (_name, update, field) => {
      try {
         assertValidUpdate(update);
         expect.fail("expected an invariant error");
      } catch (err) {
         expect(err).toBeInstanceOf(UpdateInvariantError);
         expect((err as UpdateInvariantError).field).toBe(field);
      }
   });
});

describe("mentions", () => {
   it("finds names and type/name mentions, leaving emails and trailing stops out", () => {
      expect(
         mentionsIn(
            "@fde-investigator see this. Ask @claude/prompt-engineer. Mail a@b.com, cc @rohit.",
         ),
      ).toEqual(["fde-investigator", "claude/prompt-engineer", "rohit"]);
      expect(mentionsIn("no mentions here")).toEqual([]);
   });
});
