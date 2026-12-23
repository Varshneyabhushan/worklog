import { Brief, type BriefSection } from "../../entities/brief";
import type { BriefRepository } from "../../services/brief/models";
import type { LocalDate } from "../../utils/dates";
import type { Db } from "./database";

interface BriefRow {
   date: string;
   since: string | null;
   sections: string;
   checks: string;
   saved_at: string;
}

export default class SqliteBriefRepository implements BriefRepository {
   constructor(private readonly db: Db) {}

   get(date: LocalDate): Brief | null {
      const row = this.db.prepare("SELECT * FROM briefs WHERE date = ?").get(date) as
         BriefRow | undefined;
      return row ? toBrief(row) : null;
   }

   latest(): Brief | null {
      const row = this.db.prepare("SELECT * FROM briefs ORDER BY date DESC LIMIT 1").get() as
         BriefRow | undefined;
      return row ? toBrief(row) : null;
   }

   list(): Brief[] {
      const rows = this.db.prepare("SELECT * FROM briefs ORDER BY date DESC").all() as BriefRow[];
      return rows.map(toBrief);
   }

   save(brief: Brief): void {
      this.db
         .prepare(
            `INSERT INTO briefs (date, since, sections, checks, saved_at) VALUES (?, ?, ?, ?, ?)
             ON CONFLICT (date) DO UPDATE SET since = excluded.since, sections = excluded.sections,
                checks = excluded.checks, saved_at = excluded.saved_at`,
         )
         .run(
            brief.date,
            brief.since,
            JSON.stringify(brief.sections),
            JSON.stringify(brief.checks),
            brief.savedAt.toISOString(),
         );
   }

   saveAndPrune(brief: Brief, keep: number): void {
      this.db.transaction(() => {
         this.save(brief);
         this.db
            .prepare(
               "DELETE FROM briefs WHERE date NOT IN (SELECT date FROM briefs ORDER BY date DESC LIMIT ?)",
            )
            .run(keep);
      })();
   }
}

function toBrief(row: BriefRow): Brief {
   const checks = JSON.parse(row.checks) as Record<string, string>;
   return new Brief({
      date: row.date,
      since: row.since,
      sections: JSON.parse(row.sections) as BriefSection[],
      savedAt: new Date(row.saved_at),
      checks: Object.fromEntries(Object.entries(checks).map(([id, at]) => [id, new Date(at)])),
   });
}
