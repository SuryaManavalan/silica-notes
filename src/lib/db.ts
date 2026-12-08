import "server-only";
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { SAMPLE_NOTES } from "./sample-notes";

const DB_PATH = process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "silicanotes.db");

function open() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      created_at    INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token      TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS notes (
      id         TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title      TEXT NOT NULL DEFAULT '',
      body       TEXT NOT NULL DEFAULT '',
      pinned     INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS notes_user_updated ON notes(user_id, updated_at DESC);
  `);
  return db;
}

/** Additive migrations. Runs on every module load (cheap), including after dev hot reloads. */
function migrate(db: Database.Database) {
  const cols = new Set((db.prepare("PRAGMA table_info(notes)").all() as { name: string }[]).map((c) => c.name));
  // Semantic sort: embeddings are computed in the browser and stored per note.
  if (!cols.has("embedding")) db.exec("ALTER TABLE notes ADD COLUMN embedding BLOB");
  if (!cols.has("embedding_hash")) db.exec("ALTER TABLE notes ADD COLUMN embedding_hash TEXT");
  if (!cols.has("embedding_model")) db.exec("ALTER TABLE notes ADD COLUMN embedding_model TEXT");
  // Dev sandbox (`/?dev=true`): sample notes kept apart from the user's real notes.
  if (!cols.has("sandbox")) db.exec("ALTER TABLE notes ADD COLUMN sandbox INTEGER NOT NULL DEFAULT 0");
  // Apple Notes import: where a note came from, and its stable key there (the Apple creation time).
  if (!cols.has("source")) db.exec("ALTER TABLE notes ADD COLUMN source TEXT");
  if (!cols.has("source_key")) db.exec("ALTER TABLE notes ADD COLUMN source_key TEXT");
  if (!cols.has("folder")) db.exec("ALTER TABLE notes ADD COLUMN folder TEXT");
  // The folder the source app last reported, so a sync only moves a note when it moved there
  // (and doesn't undo a move made in Silica).
  if (!cols.has("source_folder")) {
    db.exec("ALTER TABLE notes ADD COLUMN source_folder TEXT");
    db.exec("UPDATE notes SET source_folder = folder WHERE source IS NOT NULL");
  }
  // Folders made in Silica (they exist even while empty). Notes' folders are also folders.
  db.exec(`
    CREATE TABLE IF NOT EXISTS folders (
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name       TEXT NOT NULL COLLATE NOCASE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, name)
    );
  `);
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS notes_source_key ON notes(user_id, source, source_key)
      WHERE source IS NOT NULL;
    CREATE TABLE IF NOT EXISTS sync_tokens (
      user_id      INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      token_hash   TEXT NOT NULL UNIQUE,
      created_at   INTEGER NOT NULL,
      last_used_at INTEGER
    );
  `);
}

// Reuse one connection across dev hot reloads.
const g = globalThis as unknown as { __db?: Database.Database };
export const db = g.__db ?? (g.__db = open());
migrate(db);

export type Note = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
  /** Where the note was imported from ("apple"), or null for notes written in Silica. */
  source: string | null;
  /** Folder in the source app (Apple Notes), or null. */
  folder: string | null;
};

type NoteRow = {
  id: string;
  title: string;
  body: string;
  pinned: number;
  created_at: number;
  updated_at: number;
  source: string | null;
  folder: string | null;
};

export const toNote = (r: NoteRow): Note => ({
  id: r.id,
  title: r.title,
  body: r.body,
  pinned: !!r.pinned,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  source: r.source,
  folder: r.folder,
});

export function listNotes(userId: number, sandbox = false): Note[] {
  const rows = db
    .prepare(
      `SELECT id, title, body, pinned, created_at, updated_at, source, folder FROM notes
       WHERE user_id = ? AND sandbox = ? ORDER BY updated_at DESC`,
    )
    .all(userId, sandbox ? 1 : 0) as NoteRow[];
  return rows.map(toNote);
}

/** Fill the user's dev sandbox with sample notes, unless it already has notes (or `reset`). */
export function seedSandbox(userId: number, { reset = false } = {}) {
  db.transaction(() => {
    if (reset) db.prepare("DELETE FROM notes WHERE user_id = ? AND sandbox = 1").run(userId);
    const has = db.prepare("SELECT 1 FROM notes WHERE user_id = ? AND sandbox = 1 LIMIT 1").get(userId);
    if (has) return;
    const now = Date.now();
    const insert = db.prepare(
      `INSERT INTO notes (id, user_id, title, body, pinned, created_at, updated_at, sandbox)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
    );
    for (const [title, body, age, pinned] of SAMPLE_NOTES) {
      insert.run(crypto.randomUUID(), userId, title, body, pinned ? 1 : 0, now - age - 86_400_000, now - age);
    }
  })();
}

export function listFolders(userId: number): string[] {
  return (db.prepare("SELECT name FROM folders WHERE user_id = ? ORDER BY name").all(userId) as { name: string }[]).map(
    (r) => r.name,
  );
}
