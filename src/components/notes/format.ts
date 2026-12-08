import type { Note } from "@/lib/db";

const DAY = 24 * 60 * 60 * 1000;

const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

export function noteTitle(n: Pick<Note, "title" | "body">) {
  return n.title.trim() || n.body.trim().split("\n")[0]?.slice(0, 80) || "New Note";
}

export function notePreview(n: Pick<Note, "title" | "body">) {
  const lines = n.body
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  // If the title came from the body, skip that line in the preview.
  if (!n.title.trim()) lines.shift();
  return lines[0] ?? "No additional text";
}

/** Compact date for the list: time today, "Yesterday", weekday this week, else short date. */
export function listDate(t: number, now = Date.now()) {
  const today = startOfDay(now);
  if (t >= today) return new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (t >= today - DAY) return "Yesterday";
  if (t >= today - 6 * DAY) return new Date(t).toLocaleDateString([], { weekday: "long" });
  return new Date(t).toLocaleDateString([], { month: "numeric", day: "numeric", year: "2-digit" });
}

/** Full date shown at the top of the editor. */
export function longDate(t: number) {
  const d = new Date(t);
  const date = d.toLocaleDateString([], { month: "long", day: "numeric", year: "numeric" });
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return `${date} at ${time}`;
}

export type NoteGroup = { label: string; notes: Note[] };

/** Apple Notes–style grouping: Pinned, Today, Yesterday, Previous 7/30 Days, then months/years. */
export function groupNotes(notes: Note[], now = Date.now()): NoteGroup[] {
  const today = startOfDay(now);
  const thisYear = new Date(now).getFullYear();
  const groups = new Map<string, Note[]>();
  const push = (label: string, n: Note) => {
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push(n);
  };

  const sorted = [...notes].sort((a, b) => b.updatedAt - a.updatedAt);
  for (const n of sorted) if (n.pinned) push("Pinned", n);
  for (const n of sorted) {
    if (n.pinned) continue;
    const t = n.updatedAt;
    if (t >= today) push("Today", n);
    else if (t >= today - DAY) push("Yesterday", n);
    else if (t >= today - 7 * DAY) push("Previous 7 Days", n);
    else if (t >= today - 30 * DAY) push("Previous 30 Days", n);
    else {
      const d = new Date(t);
      push(
        d.getFullYear() === thisYear
          ? d.toLocaleDateString([], { month: "long" })
          : String(d.getFullYear()),
        n,
      );
    }
  }
  return [...groups].map(([label, notes]) => ({ label, notes }));
}
