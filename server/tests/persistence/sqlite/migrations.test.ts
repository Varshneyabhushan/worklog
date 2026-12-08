import fs from "fs";
import os from "os";
import path from "path";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { openDatabase } from "../../../src/persistence/sqlite/database";
import { MIGRATIONS } from "../../../src/persistence/sqlite/schema";
import SqliteTaskRepository from "../../../src/persistence/sqlite/tasks";
import SqliteUpdateRepository from "../../../src/persistence/sqlite/updates";

function databaseAt(version: number): { file: string; db: Database.Database } {
   const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "worklog-db-")), "old.db");
   const db = new Database(file);
   for (const migration of MIGRATIONS.slice(0, version)) db.exec(migration);
   db.pragma(`user_version = ${version}`);
   return { file, db };
}

describe("migrations", () => {
   it("keeps every update posted before remarks existed in the Summary", () => {
      const { file, db: v1 } = databaseAt(1);
      v1.exec(`
         INSERT INTO tasks (id, title, description, status, priority, tags, links, assignee)
         VALUES ('W-1', 't', 'd', 'picked', 'normal', '[]', '[]', 'self');
         INSERT INTO updates (task_id, body, by, at) VALUES ('W-1', 'old', 'self', '2026-11-02T06:00:00.000Z');
      `);
      v1.close();

      const db = openDatabase(file);
      expect(db.pragma("user_version", { simple: true })).toBe(MIGRATIONS.length);
      expect(new SqliteUpdateRepository(db).getById(1)?.kind).toBe("update");
   });

   it("turns remarks into comments, in the updates and in the history", () => {
      const { file, db: v2 } = databaseAt(2);
      v2.exec(`
         INSERT INTO tasks (id, title, description, status, priority, tags, links, assignee)
         VALUES ('W-1', 't', 'd', 'picked', 'normal', '[]', '[]', 'self');
         INSERT INTO updates (task_id, body, by, at, in_summary)
         VALUES ('W-1', 'kept', 'self', '2026-11-02T06:00:00.000Z', 1),
                ('W-1', 'aside', 'self', '2026-11-02T07:00:00.000Z', 0);
         INSERT INTO task_events (task_id, at, by, data)
         VALUES ('W-1', '2026-11-02T08:00:00.000Z', 'self',
                 '{"kind":"update_summary_changed","updateId":2,"inSummary":false}');
      `);
      v2.close();

      const db = openDatabase(file);
      const updates = new SqliteUpdateRepository(db);
      expect([updates.getById(1)?.kind, updates.getById(2)?.kind]).toEqual(["update", "comment"]);
      const event = db.prepare("SELECT data FROM task_events").get() as { data: string };
      expect(JSON.parse(event.data)).toEqual({
         kind: "update_kind_changed",
         updateId: 2,
         to: "comment",
      });
   });

   it("gives every recorded author and assignee a type", () => {
      const { file, db: v3 } = databaseAt(3);
      v3.exec(`
         INSERT INTO tasks (id, title, description, status, priority, tags, links, assignee)
         VALUES ('W-1', 't', 'd', 'picked', 'normal', '[]', '[]', 'self');
         INSERT INTO updates (task_id, body, by, at, kind)
         VALUES ('W-1', 'red', 'routine', '2026-11-02T06:00:00.000Z', 'comment');
         INSERT INTO task_events (task_id, at, by, data)
         VALUES ('W-1', '2026-11-02T05:00:00.000Z', 'self', '{"kind":"created","status":"picked"}'),
                ('W-1', '2026-11-02T06:00:00.000Z', 'routine', '{"kind":"update_added","updateId":1}');
      `);
      v3.close();

      const db = openDatabase(file);
      const task = new SqliteTaskRepository(db).getById("W-1");
      expect(task?.assignee).toEqual({ type: "user", name: "self" });
      expect(task?.events.map((event) => event.by)).toEqual([
         { type: "user", name: "self" },
         { type: "system", name: "routine" },
      ]);
      expect(new SqliteUpdateRepository(db).getById(1)?.by).toEqual({
         type: "system",
         name: "routine",
      });
   });

   it("starts numbering tasks after the highest W- id already taken", () => {
      const { file, db: v4 } = databaseAt(4);
      v4.exec(`
         INSERT INTO tasks (id, title, description, status, priority, tags, links, assignee)
         VALUES ('W-5', 't', 'd', 'picked', 'normal', '[]', '[]', 'self'),
                ('FDE-900', 't', 'd', 'picked', 'normal', '[]', '[]', 'self');
      `);
      v4.close();

      expect(new SqliteTaskRepository(openDatabase(file)).nextSequence()).toBe(6);
   });
});
