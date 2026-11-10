import { describe, expect, it } from "vitest";
import { invalidationFor } from "../src/web/live";

describe("live changes", () => {
   it("refetches only the live run on a run's progress", () => {
      expect(invalidationFor({ kind: "run", id: "W-5" })).toEqual(["run", "W-5"]);
   });

   it("refetches everything on any other change", () => {
      expect(invalidationFor({ kind: "task", id: "W-5" })).toBeNull();
   });
});
