import { describe, expect, it } from "vitest";
import { makeApp } from "../fakes/app";

const SECTIONS = [
   {
      id: "linear",
      title: "Linear",
      items: [
         {
            id: "fde-447-ask",
            level: "urgent",
            text: "FDE-447: Kuldeep asks for the refined artifact",
            links: [{ label: "comment", url: "https://linear.app/t/issue/FDE-447#comment-1" }],
            taskId: "fde-447",
         },
         { id: "email-5255-fyi", level: "fyi", text: "EMAIL-5255: Laxmi acknowledged" },
      ],
   },
   {
      id: "github",
      title: "GitHub",
      items: [{ id: "pr-23", level: "todo", text: "PR #23 approved, not merged" }],
   },
];

describe("brief use cases", () => {
   it("saves today's brief, giving urgent and todo items a checkbox", async () => {
      const { useCases } = makeApp();
      const brief = await useCases.saveBrief.execute({ since: "2026-11-02", sections: SECTIONS });
      expect(brief.date).toBe("2026-11-03");
      expect(brief.items.map((item) => [item.id, item.checkable])).toEqual([
         ["fde-447-ask", true],
         ["email-5255-fyi", false],
         ["pr-23", true],
      ]);
      expect(brief.item("fde-447-ask").taskId).toBe("FDE-447");
      expect(JSON.parse(JSON.stringify(brief)).progress).toEqual({ checkable: 2, checked: 0 });
   });

   it("records a tick and its removal, and reads them back", async () => {
      const { useCases, clock } = makeApp();
      await useCases.saveBrief.execute({ sections: SECTIONS });
      clock.set("2026-11-03T06:00:00Z");
      await useCases.checkBriefItem.execute({
         date: "2026-11-03",
         itemId: "pr-23",
         checked: true,
      });
      const ticked = await useCases.getBrief.execute({});
      expect(ticked.checks).toEqual({ "pr-23": new Date("2026-11-03T06:00:00Z") });

      await useCases.checkBriefItem.execute({
         date: "2026-11-03",
         itemId: "pr-23",
         checked: false,
      });
      expect((await useCases.getBrief.execute({ date: "2026-11-03" })).checks).toEqual({});
   });

   it("refuses a tick on an item without a checkbox, or on one it does not have", async () => {
      const { useCases } = makeApp();
      await useCases.saveBrief.execute({ sections: SECTIONS });
      const tick = (itemId: string) =>
         useCases.checkBriefItem.execute({ date: "2026-11-03", itemId, checked: true });
      await expect(tick("email-5255-fyi")).rejects.toThrow("has no checkbox");
      await expect(tick("nope")).rejects.toMatchObject({ name: "BriefItemNotFoundError" });
   });

   it("keeps the ticks of the items a re-run still lists", async () => {
      const { useCases } = makeApp();
      await useCases.saveBrief.execute({ sections: SECTIONS });
      for (const itemId of ["fde-447-ask", "pr-23"]) {
         await useCases.checkBriefItem.execute({ date: "2026-11-03", itemId, checked: true });
      }
      const rerun = await useCases.saveBrief.execute({ sections: [SECTIONS[0]] });
      expect(Object.keys(rerun.checks)).toEqual(["fde-447-ask"]);
   });

   it("keeps only the newest 7 briefs", async () => {
      const { useCases } = makeApp();
      for (let day = 1; day <= 9; day++) {
         await useCases.saveBrief.execute({
            date: `2026-11-0${day}`,
            sections: SECTIONS,
         });
      }
      const dates = (await useCases.listBriefs.execute()).map((brief) => brief.date);
      expect(dates).toEqual([
         "2026-11-09",
         "2026-11-08",
         "2026-11-07",
         "2026-11-06",
         "2026-11-05",
         "2026-11-04",
         "2026-11-03",
      ]);
   });

   it("refuses duplicate item ids and ids that are not lowercase-hyphenated", async () => {
      const { useCases } = makeApp();
      const twice = [{ ...SECTIONS[1], items: [...SECTIONS[1].items, ...SECTIONS[1].items] }];
      await expect(useCases.saveBrief.execute({ sections: twice })).rejects.toThrow(
         'two items share the id "pr-23"',
      );
      const badId = [{ ...SECTIONS[1], items: [{ ...SECTIONS[1].items[0], id: "PR 23" }] }];
      await expect(useCases.saveBrief.execute({ sections: badId })).rejects.toThrow(
         "lowercase-hyphenated",
      );
   });

   it("says when there is no brief yet", async () => {
      const { useCases } = makeApp();
      await expect(useCases.getBrief.execute({})).rejects.toMatchObject({
         name: "BriefNotFoundError",
      });
   });
});
