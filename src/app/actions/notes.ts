"use server";

import { db } from "@/lib/db";
import { getUser } from "@/lib/auth";

const ID_RE = /^[0-9a-f-]{36}$/i;
const MAX_TITLE = 1_000;
const MAX_BODY = 1_000_000;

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
  data: { title: string; body: string; pinned: boolean },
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
  const now = Date.now();
  db.prepare(
    `INSERT INTO notes (id, user_id, title, body, pinned, created_at, updated_at)
     VALUES (@id, @uid, @title, @body, @pinned, @now, @now)
     ON CONFLICT(id) DO UPDATE SET
       title = excluded.title,
       body = excluded.body,
       pinned = excluded.pinned,
       updated_at = CASE
         WHEN notes.title IS NOT excluded.title OR notes.body IS NOT excluded.body
         THEN excluded.updated_at ELSE notes.updated_at END
     WHERE notes.user_id = excluded.user_id`,
  ).run({ id, uid, title: data.title, body: data.body, pinned: data.pinned ? 1 : 0, now });
}

export async function deleteNote(id: string): Promise<void> {
  const uid = await userId();
  if (typeof id !== "string") return;
  db.prepare("DELETE FROM notes WHERE id = ? AND user_id = ?").run(id, uid);
}
