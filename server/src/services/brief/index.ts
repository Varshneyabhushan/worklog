import { Brief, type BriefSection } from "../../entities/brief";
import { assertValidBrief } from "../../entities/brief/validation";
import type { LocalDate } from "../../utils/dates";
import { BriefNotFoundError } from "./errors";
import type { BriefRepository } from "./models";

export * from "./errors";

export const BRIEFS_KEPT = 7;

export class BriefService {
   constructor(private readonly repo: BriefRepository) {}

   save(date: LocalDate, since: LocalDate | null, sections: BriefSection[], at: Date): Brief {
      const existing = this.repo.get(date);
      const brief = existing
         ? existing.replaceSections(sections, since, at)
         : new Brief({ date, since, sections, savedAt: at, checks: {} });
      assertValidBrief(brief);
      this.repo.saveAndPrune(brief, BRIEFS_KEPT);
      return brief;
   }

   get(date: LocalDate | null): Brief {
      const brief = date === null ? this.repo.latest() : this.repo.get(date);
      if (!brief) throw new BriefNotFoundError(date);
      return brief;
   }

   list(): Brief[] {
      return this.repo.list();
   }

   setChecked(date: LocalDate, itemId: string, checked: boolean, at: Date): Brief {
      const brief = this.get(date).setChecked(itemId, checked, at);
      this.repo.save(brief);
      return brief;
   }
}
