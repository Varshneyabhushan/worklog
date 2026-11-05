import type { ActorType } from "../../entities/actor";
import { Update, type UpdateKind } from "../../entities/update";
import type { NewUpdate, UpdateRepository } from "../../services/update/models";
import type { Db } from "./database";

interface UpdateRow {
   id: number;
   task_id: string;
   body: string;
   by: string;
   by_type: ActorType;
   at: string;
   kind: UpdateKind;
}

export default class SqliteUpdateRepository implements UpdateRepository {
   constructor(private readonly db: Db) {}

   add(update: NewUpdate): Update {
      const { lastInsertRowid } = this.db
         .prepare(
            "INSERT INTO updates (task_id, body, by_type, by, at, kind) VALUES (?, ?, ?, ?, ?, ?)",
         )
         .run(
            update.taskId,
            update.body,
            update.by.type,
            update.by.name,
            update.at.toISOString(),
            update.kind,
         );
      return this.getById(Number(lastInsertRowid)) as Update;
   }

   getById(id: number): Update | null {
      const row = this.db.prepare("SELECT * FROM updates WHERE id = ?").get(id) as
         UpdateRow | undefined;
      return row ? toUpdate(row) : null;
   }

   listByTask(taskId: string): Update[] {
      const rows = this.db
         .prepare("SELECT * FROM updates WHERE task_id = ? ORDER BY at, id")
         .all(taskId) as UpdateRow[];
      return rows.map(toUpdate);
   }

   listBetween(from: Date, to: Date): Update[] {
      const rows = this.db
         .prepare("SELECT * FROM updates WHERE at >= ? AND at < ? ORDER BY at, id")
         .all(from.toISOString(), to.toISOString()) as UpdateRow[];
      return rows.map(toUpdate);
   }

   save(update: Update): Update {
      this.db
         .prepare("UPDATE updates SET task_id = ?, body = ?, kind = ? WHERE id = ?")
         .run(update.taskId, update.body, update.kind, update.id);
      return this.getById(update.id) as Update;
   }

   delete(id: number): boolean {
      return this.db.prepare("DELETE FROM updates WHERE id = ?").run(id).changes > 0;
   }
}

function toUpdate(row: UpdateRow): Update {
   return new Update({
      id: row.id,
      taskId: row.task_id,
      body: row.body,
      by: { type: row.by_type, name: row.by },
      at: new Date(row.at),
      kind: row.kind,
   });
}
