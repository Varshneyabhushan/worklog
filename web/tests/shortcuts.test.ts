import { describe, expect, it } from "vitest";
import { shortcutFor } from "../src/web/shortcuts";

describe("shortcutFor", () => {
   const pages = ["#/", "#/briefs", "#/tasks"];

   it("maps number keys to pages and slash to search", () => {
      expect(shortcutFor("1", pages)).toBe("#/");
      expect(shortcutFor("3", pages)).toBe("#/tasks");
      expect(shortcutFor("/", pages)).toBe("search");
   });

   it("ignores other keys", () => {
      expect(shortcutFor("4", pages)).toBeNull();
      expect(shortcutFor("0", pages)).toBeNull();
      expect(shortcutFor("a", pages)).toBeNull();
   });
});
