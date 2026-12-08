"use server";

import { db, seedSandbox } from "@/lib/db";
import { getUser } from "@/lib/auth";
import { DEFAULT_FOLDER, FOLDER_MAX } from "@/lib/folders";

const ID_RE = /^[0-9a-f-]{36}$/i;
const MAX_TITLE = 1_000;
const MAX_BODY = 1_000_000;

/** Folder names are stored as given; the default folder ("Notes") is stored as null. */
function cleanFolder(f: unknown): string | null {
  if (typeof f !== "string") return null;
  const name = f.trim().slice(0, FOLDER_MAX);
  return !name || name.toLowerCase() === DEFAULT_FOLDER.toLowerCase() ? null : name;
}

async function userId() {
  const user = await getUser();
  if (!user) throw new Error("Not signed in");
  return user.id;
}

/**
 * Create-or-update. Notes are created on the client, so the first save inserts.
 * `updated_at` only moves when the text changes, so pinning doesn't reorder notes.
 */
export async function saveNote(
  id: string,
  data: { title: string; body: string; pinned: boolean; /** Only used on creation. */ folder?: string | null },
  /** Only used when the note is first created. */
  sandbox = false,
): Promise<void> {
  const uid = await userId();
  if (
    typeof id !== "string" ||
    !ID_RE.test(id) ||
    typeof data?.title !== "string" ||
    typeof data?.body !== "string" ||
    data.title.length > MAX_TITLE ||
    data.body.length > MAX_BODY
  ) {
    throw new Error("Invalid note");
  }
  const folder = cleanFolder(data.folder);
  const now = Date.now();
  db.prepare(
    `INSERT INTO notes (id, user_id, title, body, pinned, created_at, updated_at, sandbox, folder)
     VALUES (@id, @uid, @title, @body, @pinned, @now, @now, @sandbox, @folder)
     ON CONFLICT(id) DO UPDATE SET
       title = excluded.title,
       body = excluded.body,
       pinned = excluded.pinned,
       updated_at = CASE
         WHEN notes.title IS NOT excluded.title OR notes.body IS NOT excluded.body
         THEN excluded.updated_at ELSE notes.updated_at END
     WHERE notes.user_id = excluded.user_id`,
  ).run({ id, uid, title: data.title, body: data.body, pinned: data.pinned ? 1 : 0, now, sandbox: sandbox ? 1 : 0, folder });
}

export async function deleteNote(id: string): Promise<void> {
  const uid = await userId();
  if (typeof id !== "string") return;
  db.prepare("DELETE FROM notes WHERE id = ? AND user_id = ?").run(id, uid);
}

/** Dev sandbox: restore the sample notes to their original state. */
export async function resetSandbox(): Promise<void> {
  seedSandbox(await userId(), { reset: true });
}

/** Move a note to a folder (null or "Notes": the default folder). */
export async function moveNote(id: string, folder: string | null): Promise<void> {
  const uid = await userId();
  if (typeof id !== "string") return;
  db.prepare("UPDATE notes SET folder = ? WHERE id = ? AND user_id = ?").run(cleanFolder(folder), id, uid);
}

export async function createFolder(name: string): Promise<string> {
  const uid = await userId();
  const clean = cleanFolder(name);
  if (!clean) throw new Error("Choose a different name");
  db.prepare("INSERT OR IGNORE INTO folders (user_id, name, created_at) VALUES (?, ?, ?)").run(uid, clean, Date.now());
  return clean;
}

export async function renameFolder(from: string, to: string): Promise<string> {
  const uid = await userId();
  const src = cleanFolder(from);
  const dest = cleanFolder(to);
  if (!src || !dest) throw new Error("Choose a different name");
  db.transaction(() => {
    db.prepare("DELETE FROM folders WHERE user_id = ? AND name = ?").run(uid, src);
    db.prepare("INSERT OR IGNORE INTO folders (user_id, name, created_at) VALUES (?, ?, ?)").run(uid, dest, Date.now());
    db.prepare("UPDATE notes SET folder = ? WHERE user_id = ? AND folder = ? COLLATE NOCASE").run(dest, uid, src);
  })();
  return dest;
}

/** Deletes the folder; its notes move to the default folder. */
export async function deleteFolder(name: string): Promise<void> {
  const uid = await userId();
  const src = cleanFolder(name);
  if (!src) return;
  db.transaction(() => {
    db.prepare("DELETE FROM folders WHERE user_id = ? AND name = ?").run(uid, src);
    db.prepare("UPDATE notes SET folder = NULL WHERE user_id = ? AND folder = ? COLLATE NOCASE").run(uid, src);
  })();
}
