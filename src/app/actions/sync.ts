"use server";

import { db, listNotes, type Note } from "@/lib/db";
import { getUser } from "@/lib/auth";
import { newSyncToken } from "@/lib/apple-import";

async function userId() {
  const user = await getUser();
  if (!user) throw new Error("Not signed in");
  return user.id;
}

export type SyncStatus = { connected: boolean; lastUsedAt: number | null; appleNotes: number };

export async function getSyncStatus(): Promise<SyncStatus> {
  const uid = await userId();
  const row = db.prepare("SELECT last_used_at FROM sync_tokens WHERE user_id = ?").get(uid) as
    | { last_used_at: number | null }
    | undefined;
  const { c } = db
    .prepare("SELECT count(*) AS c FROM notes WHERE user_id = ? AND source = 'apple'")
    .get(uid) as { c: number };
  return { connected: !!row, lastUsedAt: row?.last_used_at ?? null, appleNotes: c };
}

/** Creates (or replaces) the user's sync key. The plain key is only ever returned here. */
export async function createSyncToken(): Promise<string> {
  return newSyncToken(await userId());
}

export async function revokeSyncToken(): Promise<void> {
  db.prepare("DELETE FROM sync_tokens WHERE user_id = ?").run(await userId());
}

/** Fresh copy of the user's notes, to pick up imports and edits from other devices. */
export async function fetchNotes(sandbox = false): Promise<Note[]> {
  return listNotes(await userId(), sandbox);
}
