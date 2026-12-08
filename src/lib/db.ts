import "server-only";
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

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
};

type NoteRow = {
  id: string;
  title: string;
  body: string;
  pinned: number;
  created_at: number;
  updated_at: number;
};

export const toNote = (r: NoteRow): Note => ({
  id: r.id,
  title: r.title,
  body: r.body,
  pinned: !!r.pinned,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function listNotes(userId: number): Note[] {
  const rows = db
    .prepare(
      "SELECT id, title, body, pinned, created_at, updated_at FROM notes WHERE user_id = ? ORDER BY updated_at DESC",
    )
    .all(userId) as NoteRow[];
  return rows.map(toNote);
}
