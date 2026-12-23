// Each entry upgrades PRAGMA user_version by one; never edit a shipped entry, append a new one.
export const MIGRATIONS: readonly string[] = [
   `
   CREATE TABLE tasks (
      seq INTEGER PRIMARY KEY,
      id TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL,
      priority TEXT NOT NULL,
      due TEXT,
      blocked_on TEXT,
      tags TEXT NOT NULL,
      parent_id TEXT REFERENCES tasks(id),
      links TEXT NOT NULL,
      assignee TEXT NOT NULL,
      source_key TEXT UNIQUE,
      imported_from TEXT
   );

   CREATE TABLE task_events (
      id INTEGER PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id),
      at TEXT NOT NULL,
      by TEXT NOT NULL,
      reverts INTEGER REFERENCES task_events(id),
      data TEXT NOT NULL
   );
   CREATE INDEX task_events_by_task ON task_events(task_id, id);
   CREATE INDEX task_events_by_time ON task_events(at);

   CREATE TABLE updates (
      id INTEGER PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id),
      body TEXT NOT NULL,
      by TEXT NOT NULL,
      at TEXT NOT NULL
   );
   CREATE INDEX updates_by_task ON updates(task_id, id);
   CREATE INDEX updates_by_time ON updates(at);

   CREATE TABLE days (
      date TEXT PRIMARY KEY,
      summary TEXT,
      signed_off_at TEXT
   );

   CREATE TABLE day_notes (
      id INTEGER PRIMARY KEY,
      date TEXT NOT NULL REFERENCES days(date),
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
   );
   CREATE INDEX day_notes_by_date ON day_notes(date, id);

   CREATE TABLE meetings (
      id INTEGER PRIMARY KEY,
      starts_at TEXT NOT NULL,
      ends_at TEXT,
      title TEXT NOT NULL,
      join_url TEXT,
      source TEXT NOT NULL,
      cancelled INTEGER NOT NULL
   );
   CREATE INDEX meetings_by_start ON meetings(starts_at);

   CREATE VIRTUAL TABLE search USING fts5(kind UNINDEXED, ref UNINDEXED, body, tokenize = 'porter unicode61');

   CREATE TRIGGER tasks_search_insert AFTER INSERT ON tasks BEGIN
      INSERT INTO search (kind, ref, body) VALUES ('task', new.id, new.title || char(10) || new.description);
   END;
   CREATE TRIGGER tasks_search_update AFTER UPDATE OF title, description ON tasks BEGIN
      DELETE FROM search WHERE kind = 'task' AND ref = old.id;
      INSERT INTO search (kind, ref, body) VALUES ('task', new.id, new.title || char(10) || new.description);
   END;
   CREATE TRIGGER tasks_search_delete AFTER DELETE ON tasks BEGIN
      DELETE FROM search WHERE kind = 'task' AND ref = old.id;
   END;

   CREATE TRIGGER updates_search_insert AFTER INSERT ON updates BEGIN
      INSERT INTO search (kind, ref, body) VALUES ('update', CAST(new.id AS TEXT), new.body);
   END;
   CREATE TRIGGER updates_search_update AFTER UPDATE OF body ON updates BEGIN
      DELETE FROM search WHERE kind = 'update' AND ref = CAST(old.id AS TEXT);
      INSERT INTO search (kind, ref, body) VALUES ('update', CAST(new.id AS TEXT), new.body);
   END;
   CREATE TRIGGER updates_search_delete AFTER DELETE ON updates BEGIN
      DELETE FROM search WHERE kind = 'update' AND ref = CAST(old.id AS TEXT);
   END;

   CREATE TRIGGER day_notes_search_insert AFTER INSERT ON day_notes BEGIN
      INSERT INTO search (kind, ref, body) VALUES ('note', CAST(new.id AS TEXT), new.body);
   END;
   CREATE TRIGGER day_notes_search_delete AFTER DELETE ON day_notes BEGIN
      DELETE FROM search WHERE kind = 'note' AND ref = CAST(old.id AS TEXT);
   END;
   `,
   `
   ALTER TABLE updates ADD COLUMN in_summary INTEGER NOT NULL DEFAULT 1;
   `,
   `
   ALTER TABLE updates ADD COLUMN kind TEXT NOT NULL DEFAULT 'update'
      CHECK (kind IN ('update', 'comment'));
   UPDATE updates SET kind = 'comment' WHERE in_summary = 0;
   ALTER TABLE updates DROP COLUMN in_summary;
   UPDATE task_events
      SET data = json_object(
         'kind', 'update_kind_changed',
         'updateId', json_extract(data, '$.updateId'),
         'to', CASE json_extract(data, '$.inSummary') WHEN 1 THEN 'update' ELSE 'comment' END
      )
      WHERE json_extract(data, '$.kind') = 'update_summary_changed';
   `,
   `
   ALTER TABLE tasks ADD COLUMN assignee_type TEXT NOT NULL DEFAULT 'user';
   ALTER TABLE task_events ADD COLUMN by_type TEXT NOT NULL DEFAULT 'user';
   UPDATE task_events SET by_type = 'system' WHERE by = 'routine';
   ALTER TABLE updates ADD COLUMN by_type TEXT NOT NULL DEFAULT 'user';
   UPDATE updates SET by_type = 'system' WHERE by = 'routine';
   `,
   `
   CREATE TABLE task_id_sequence (last INTEGER NOT NULL);
   INSERT INTO task_id_sequence
      SELECT COALESCE(MAX(CAST(substr(id, 3) AS INTEGER)), 0) FROM tasks WHERE id LIKE 'W-%';
   -- UPDATE, not an upsert: a restore replays tasks before this table's own row
   CREATE TRIGGER tasks_id_sequence AFTER INSERT ON tasks WHEN new.id LIKE 'W-%' BEGIN
      UPDATE task_id_sequence SET last = MAX(last, CAST(substr(new.id, 3) AS INTEGER));
   END;
   `,
   `
   CREATE TABLE briefs (
      date TEXT PRIMARY KEY,
      since TEXT,
      sections TEXT NOT NULL,
      checks TEXT NOT NULL,
      saved_at TEXT NOT NULL
   );
   `,
];
