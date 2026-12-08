import "server-only";
import crypto from "node:crypto";
import { db } from "./db";

/* Apple Notes → Silica, one-way. Notes arrive from an iOS Shortcut ("Sync to Silica"), one
 * request per note. Apple gives Shortcuts no stable note ID, so a note's creation time (to the
 * second) is its key: re-syncing updates the same Silica note instead of duplicating it. */

export const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

export function newSyncToken(userId: number): string {
  const token = `sn_${crypto.randomBytes(24).toString("base64url")}`;
  db.prepare(
    `INSERT INTO sync_tokens (user_id, token_hash, created_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET token_hash = excluded.token_hash,
       created_at = excluded.created_at, last_used_at = NULL`,
  ).run(userId, hashToken(token), Date.now());
  return token;
}

export function userForToken(token: string): number | null {
  const row = db.prepare("SELECT user_id FROM sync_tokens WHERE token_hash = ?").get(hashToken(token)) as
    | { user_id: number }
    | undefined;
  if (!row) return null;
  db.prepare("UPDATE sync_tokens SET last_used_at = ? WHERE user_id = ?").run(Date.now(), row.user_id);
  return row.user_id;
}

export type AppleNoteInput = {
  title?: unknown;
  body?: unknown;
  folder?: unknown;
  created?: unknown;
  modified?: unknown;
};
export type ImportResult = "created" | "updated" | "unchanged" | "skipped";

const MAX_TITLE = 1_000;
const MAX_BODY = 1_000_000;
const SKIP_FOLDERS = new Set(["recently deleted"]);

/** Shortcuts sends ISO 8601 when the date is formatted; tolerate its default "Dec 8, 2026 at 11:03 AM" too. */
function parseDate(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v < 1e12 ? v * 1000 : v;
  if (typeof v !== "string" || !v.trim()) return null;
  const s = v.trim();
  const t = Date.parse(s) || Date.parse(s.replace(/\s+at\s+/i, " ").replace(/ /g, " "));
  return Number.isFinite(t) && t > 0 ? t : null;
}

/** Notes' "Body" sometimes arrives as HTML; reduce it to text. */
function toText(v: string): string {
  if (!/^\s*<(!doctype|html|div|p|body|h\d|ul|ol)\b/i.test(v)) return v;
  return v
    .replace(/<(br|\/div|\/p|\/h\d|\/li)\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n");
}

/** Apple's body starts with the title line; Silica keeps the title separately. */
function splitTitle(name: string, rawBody: string): { title: string; body: string } {
  const body = toText(rawBody).replace(/\r\n?/g, "\n").replace(/[\u2028\u2029]/g, "\n");
  const lines = body.split("\n");
  const first = (lines[0] ?? "").trim();
  if (name && first === name.trim()) return { title: name.trim(), body: lines.slice(1).join("\n").replace(/^\n+/, "").trimEnd() };
  if (!name && first) return { title: first, body: lines.slice(1).join("\n").replace(/^\n+/, "").trimEnd() };
  return { title: name.trim(), body: body.trimEnd() };
}

function importOne(userId: number, n: AppleNoteInput): ImportResult {
  const name = typeof n.title === "string" ? n.title : "";
  const rawBody = typeof n.body === "string" ? n.body : "";
  const folder = typeof n.folder === "string" ? n.folder.trim() : "";
  if (SKIP_FOLDERS.has(folder.toLowerCase())) return "skipped";
  const { title, body } = splitTitle(name, rawBody);
  if (!title && !body) return "skipped";
  if (title.length > MAX_TITLE || body.length > MAX_BODY) return "skipped";

  const created = parseDate(n.created);
  const modified = parseDate(n.modified) ?? Date.now();
  // Creation time to the second; without one, fall back to the title (best effort).
  const key = created
    ? `c:${Math.floor(created / 1000)}`
    : `t:${crypto.createHash("sha1").update(title).digest("hex")}`;

  const existing = db
    .prepare("SELECT id, title, body, source_folder FROM notes WHERE user_id = ? AND source = 'apple' AND source_key = ?")
    .get(userId, key) as { id: string; title: string; body: string; source_folder: string | null } | undefined;

  if (existing) {
    // Moved to another folder in Apple Notes: follow it. (A move made in Silica is kept until then.)
    // Not an edit, so the note's date doesn't change.
    if ((existing.source_folder ?? "") !== folder) {
      db.prepare("UPDATE notes SET folder = ?, source_folder = ? WHERE id = ?").run(folder || null, folder || null, existing.id);
    }
    if (existing.title === title && existing.body === body) return "unchanged";
    db.prepare("UPDATE notes SET title = ?, body = ?, updated_at = ? WHERE id = ?").run(
      title,
      body,
      Math.max(modified, 0),
      existing.id,
    );
    return "updated";
  }
  db.prepare(
    `INSERT INTO notes (id, user_id, title, body, pinned, created_at, updated_at, sandbox, source, source_key, folder, source_folder)
     VALUES (?, ?, ?, ?, 0, ?, ?, 0, 'apple', ?, ?, ?)`,
  ).run(crypto.randomUUID(), userId, title, body, created ?? modified, modified, key, folder || null, folder || null);
  return "created";
}

/** One note at a time is fine for a handful; a full sync of hundreds runs in one transaction. */
export const importAppleNote = (userId: number, n: AppleNoteInput): ImportResult =>
  n && typeof n === "object" ? importOne(userId, n) : "skipped";

export const importAppleNotes = db.transaction((userId: number, notes: AppleNoteInput[]) => {
  const counts: Record<ImportResult, number> = { created: 0, updated: 0, unchanged: 0, skipped: 0 };
  for (const n of notes) counts[importAppleNote(userId, n)]++;
  return counts;
});
