import type { Note } from "@/lib/db";
import { folderKey } from "@/lib/folders";

/** Which notes semantic sort works on. `folders: null` means every folder. */
export type Scope = { days: number | null; folders: string[] | null };
export const ALL_NOTES: Scope = { days: null, folders: null };

export const DAY_OPTIONS: { days: number | null; label: string }[] = [
  { days: null, label: "Any time" },
  { days: 7, label: "Past week" },
  { days: 30, label: "Past month" },
  { days: 90, label: "Past 3 months" },
  { days: 365, label: "Past year" },
];

export const folderLabel = (f: string) => f;

export function scopeFilter({ days, folders }: Scope) {
  const since = days === null ? null : Date.now() - days * 86_400_000;
  const set = folders === null ? null : new Set(folders);
  return (n: Note) => (since === null || n.updatedAt >= since) && (set === null || set.has(folderKey(n)));
}

/** Folders present in the notes, most notes first. Empty when everything is in one folder. */
export function folderOptions(notes: Note[]): { folder: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const n of notes) counts.set(folderKey(n), (counts.get(folderKey(n)) ?? 0) + 1);
  if (counts.size < 2) return [];
  return [...counts].map(([folder, count]) => ({ folder, count })).sort((a, b) => b.count - a.count);
}

export const isWholeScope = (s: Scope) => s.days === null && s.folders === null;
