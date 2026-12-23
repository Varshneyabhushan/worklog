import type { Brief, BriefItem, BriefLevel, BriefSection } from "../shared/types";

export const LEVEL_LABELS: Record<BriefLevel, string> = {
   urgent: "Urgent",
   todo: "To do",
   fyi: "FYI",
   ok: "OK",
};

const RANK: Record<BriefLevel, number> = { urgent: 0, todo: 1, fyi: 2, ok: 3 };

export interface BriefLayout {
   needsYou: { item: BriefItem; section: string }[];
   sections: { section: BriefSection; items: BriefItem[]; movedUp: number }[];
   progress: { checked: number; checkable: number };
}

/** Urgent items are lifted out of their sections; the rest sort by level, keeping the routine's order within one. */
export function layOut(brief: Brief): BriefLayout {
   const all = brief.sections.flatMap((section) => section.items);
   const checkable = all.filter((item) => item.checkable);
   return {
      needsYou: brief.sections.flatMap((section) =>
         section.items
            .filter((item) => item.level === "urgent")
            .map((item) => ({ item, section: section.title })),
      ),
      sections: brief.sections.map((section) => {
         const rest = section.items.filter((item) => item.level !== "urgent");
         return {
            section,
            items: [...rest].sort((a, b) => RANK[a.level] - RANK[b.level]),
            movedUp: section.items.length - rest.length,
         };
      }),
      progress: {
         checkable: checkable.length,
         checked: checkable.filter((item) => item.id in brief.checks).length,
      },
   };
}

export function withCheck(brief: Brief, itemId: string, checked: boolean, at: string): Brief {
   const { [itemId]: _previous, ...others } = brief.checks;
   return { ...brief, checks: checked ? { ...others, [itemId]: at } : others };
}

/** ["comment", "comment", "PR"] → ["comment 1", "comment 2", "PR"]. */
export function numberRepeats(labels: string[]): string[] {
   const seen = new Map<string, number>();
   return labels.map((label) => {
      const total = labels.filter((other) => other === label).length;
      if (total === 1) return label;
      const nth = (seen.get(label) ?? 0) + 1;
      seen.set(label, nth);
      return `${label} ${nth}`;
   });
}
