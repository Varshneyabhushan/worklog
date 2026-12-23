import { describe, expect, it } from "vitest";
import type { Brief, BriefItem } from "../src/shared/types";
import { layOut, numberRepeats, withCheck } from "../src/web/briefLayout";

const item = (id: string, level: BriefItem["level"], checkable = level !== "fyi"): BriefItem => ({
   id,
   level,
   text: id,
   detail: null,
   links: [],
   taskId: null,
   checkable,
});

const BRIEF: Brief = {
   date: "2026-12-18",
   since: "2026-12-17",
   savedAt: "2026-12-18T04:00:00Z",
   sections: [
      {
         id: "linear",
         title: "Linear",
         items: [item("a-fyi", "fyi"), item("b-todo", "todo"), item("c-urgent", "urgent")],
      },
      { id: "mail", title: "Mail", items: [item("d-urgent", "urgent")] },
   ],
   checks: { "b-todo": "2026-12-18T05:00:00Z" },
};

describe("layOut", () => {
   it("lifts urgent items out of their sections, with the section they came from", () => {
      const { needsYou, sections } = layOut(BRIEF);
      expect(needsYou.map(({ item, section }) => [item.id, section])).toEqual([
         ["c-urgent", "Linear"],
         ["d-urgent", "Mail"],
      ]);
      expect(sections.map(({ items, movedUp }) => [items.map((i) => i.id), movedUp])).toEqual([
         [["b-todo", "a-fyi"], 1],
         [[], 1],
      ]);
   });

   it("counts ticks over the items that have a checkbox", () => {
      expect(layOut(BRIEF).progress).toEqual({ checked: 1, checkable: 3 });
   });
});

describe("withCheck", () => {
   it("adds and removes a tick", () => {
      const ticked = withCheck(BRIEF, "c-urgent", true, "2026-12-18T06:00:00Z");
      expect(Object.keys(ticked.checks)).toEqual(["b-todo", "c-urgent"]);
      expect(withCheck(ticked, "b-todo", false, "x").checks).toEqual({
         "c-urgent": "2026-12-18T06:00:00Z",
      });
   });
});

describe("numberRepeats", () => {
   it("numbers only the labels that repeat", () => {
      expect(numberRepeats(["comment", "PR", "comment"])).toEqual(["comment 1", "PR", "comment 2"]);
      expect(numberRepeats(["PR"])).toEqual(["PR"]);
   });
});
