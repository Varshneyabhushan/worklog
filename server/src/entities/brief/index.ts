import type { LocalDate } from "../../utils/dates";
import { BriefInvariantError, BriefItemNotFoundError } from "./errors";

export * from "./errors";

/** Most pressing first. */
export const BRIEF_LEVELS = ["urgent", "todo", "fyi", "ok"] as const;
export type BriefLevel = (typeof BRIEF_LEVELS)[number];

export interface BriefLink {
   label: string;
   url: string;
}

export interface BriefItem {
   id: string;
   level: BriefLevel;
   text: string;
   detail: string | null;
   links: BriefLink[];
   taskId: string | null;
   checkable: boolean;
}

export interface BriefSection {
   id: string;
   title: string;
   items: BriefItem[];
}

export interface BriefProps {
   date: LocalDate;
   since: LocalDate | null;
   sections: BriefSection[];
   savedAt: Date;
   /** When each ticked item was ticked, by item id. */
   checks: Record<string, Date>;
}

export interface Brief extends Readonly<BriefProps> {}
export class Brief {
   constructor(props: BriefProps) {
      Object.assign(this, props);
   }

   get items(): BriefItem[] {
      return this.sections.flatMap((section) => section.items);
   }

   item(id: string): BriefItem {
      const item = this.items.find((candidate) => candidate.id === id);
      if (!item) throw new BriefItemNotFoundError(this.date, id);
      return item;
   }

   /** A re-run of the same morning keeps the ticks of the items it still lists. */
   replaceSections(sections: BriefSection[], since: LocalDate | null, savedAt: Date): Brief {
      const keptIds = new Set(
         sections.flatMap((section) =>
            section.items.filter((item) => item.checkable).map((item) => item.id),
         ),
      );
      const checks = Object.fromEntries(
         Object.entries(this.checks).filter(([id]) => keptIds.has(id)),
      );
      return new Brief({ ...this, sections, since, savedAt, checks });
   }

   setChecked(itemId: string, checked: boolean, at: Date): Brief {
      if (!this.item(itemId).checkable) {
         throw new BriefInvariantError(`"${itemId}" has no checkbox`, "itemId", itemId);
      }
      const { [itemId]: _previous, ...others } = this.checks;
      return new Brief({ ...this, checks: checked ? { ...others, [itemId]: at } : others });
   }

   toJSON() {
      const checkable = this.items.filter((item) => item.checkable);
      return {
         ...this,
         progress: {
            checkable: checkable.length,
            checked: checkable.filter((item) => item.id in this.checks).length,
         },
      };
   }
}
