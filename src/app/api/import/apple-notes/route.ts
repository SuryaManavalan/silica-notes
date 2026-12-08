import { importAppleNotes, userForToken, type AppleNoteInput } from "@/lib/apple-import";

/**
 * POST /api/import/apple-notes, called by the "Sync to Silica" Shortcut.
 *   Authorization: Bearer sn_…   (the user's sync key; Silica hands it to the shortcut on Connect)
 *   Body: notes as `{title, body, folder, created, modified}` objects, sent as a JSON array,
 *   `{notes: [...]}`, a single object, or several objects one after another (which is what a
 *   Shortcuts list of dictionaries turns into as text). An empty body just checks the key.
 */
const MAX_BYTES = 50 * 1024 * 1024;

/** Splits text holding one or more top-level JSON values (whitespace or commas between them). */
function parseJsonValues(text: string): unknown[] {
  const out: unknown[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "{" || c === "[") {
      if (depth++ === 0) start = i;
    } else if (c === "}" || c === "]") {
      if (--depth === 0) out.push(JSON.parse(text.slice(start, i + 1)));
      if (depth < 0) throw new Error("Unbalanced JSON");
    }
  }
  if (depth !== 0 || inString) throw new Error("Truncated JSON");
  return out;
}

function toNotes(values: unknown[]): AppleNoteInput[] {
  const notes: AppleNoteInput[] = [];
  for (const v of values) {
    if (Array.isArray(v)) notes.push(...toNotes(v));
    else if (v && typeof v === "object") {
      const inner = (v as { notes?: unknown }).notes;
      if (Array.isArray(inner)) notes.push(...toNotes(inner));
      else notes.push(v as AppleNoteInput);
    }
  }
  return notes;
}

export async function POST(request: Request) {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  const userId = token ? userForToken(token) : null;
  if (!userId) {
    return Response.json({ error: "Invalid sync key. Reconnect in Silica → Apple Notes." }, { status: 401 });
  }

  const text = await request.text();
  if (text.length > MAX_BYTES) return Response.json({ error: "Too much at once." }, { status: 413 });
  let list: AppleNoteInput[];
  try {
    list = toNotes(parseJsonValues(text));
  } catch {
    return Response.json({ error: "Body must be JSON." }, { status: 400 });
  }

  return Response.json({ ok: true, ...importAppleNotes(userId, list) });
}
