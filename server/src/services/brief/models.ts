import type { Brief } from "../../entities/brief";
import type { LocalDate } from "../../utils/dates";

export interface BriefRepository {
   get(date: LocalDate): Brief | null;
   latest(): Brief | null;
   /** Newest first. */
   list(): Brief[];
   save(brief: Brief): void;
   /** Saves the brief and deletes all but the newest `keep`, in one transaction. */
   saveAndPrune(brief: Brief, keep: number): void;
}
