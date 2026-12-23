import { describe, expect, it } from "vitest";
import { href, parseRoute } from "../src/web/router";

describe("parseRoute", () => {
   it("sends the root and unknown hashes to today", () => {
      expect(parseRoute("")).toEqual({ view: "today" });
      expect(parseRoute("#/")).toEqual({ view: "today" });
      expect(parseRoute("#/nonsense")).toEqual({ view: "today" });
   });

   it("reads the tasks layout from the query or the legacy paths", () => {
      expect(parseRoute("#/tasks")).toEqual({ view: "tasks", layout: null });
      expect(parseRoute("#/tasks?view=list")).toEqual({ view: "tasks", layout: "list" });
      expect(parseRoute("#/tasks?view=board")).toEqual({ view: "tasks", layout: "board" });
      expect(parseRoute("#/board")).toEqual({ view: "tasks", layout: "board" });
      expect(parseRoute("#/list")).toEqual({ view: "tasks", layout: "list" });
   });

   it("reads task and day pages", () => {
      expect(parseRoute("#/tasks/W-974")).toEqual({ view: "task", id: "W-974" });
      expect(parseRoute("#/days/2026-11-05")).toEqual({ view: "days", date: "2026-11-05" });
      expect(parseRoute("#/days")).toEqual({ view: "days", date: null });
      expect(parseRoute("#/agents")).toEqual({ view: "agents" });
      expect(parseRoute("#/briefs")).toEqual({ view: "briefs", date: null });
      expect(parseRoute("#/briefs/2026-12-18")).toEqual({ view: "briefs", date: "2026-12-18" });
   });
});

describe("href", () => {
   it("builds the hashes", () => {
      expect(href.today).toBe("#/");
      expect(href.tasks()).toBe("#/tasks");
      expect(href.tasks("board")).toBe("#/tasks?view=board");
   });
});
