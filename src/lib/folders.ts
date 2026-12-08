/** Shared by server and client. Notes without a folder live in the default folder. */
export const DEFAULT_FOLDER = "Notes";
export const FOLDER_MAX = 60;

/** A note's folder, with no folder (and Apple's own "Notes" folder) as the default one. */
export const folderKey = (n: { folder: string | null }) => n.folder?.trim() || DEFAULT_FOLDER;

export const sameFolder = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Every folder (created ones, and ones notes are in) with note counts; the default folder first. */
export function folderSummary(notes: { folder: string | null }[], created: string[]) {
  const counts = new Map<string, { name: string; count: number }>();
  const add = (name: string, n: number) => {
    const k = name.toLowerCase();
    const e = counts.get(k);
    if (e) e.count += n;
    else counts.set(k, { name, count: n });
  };
  add(DEFAULT_FOLDER, 0);
  for (const name of created) add(name, 0);
  for (const n of notes) add(folderKey(n), 1);
  const list = [...counts.values()];
  return [
    ...list.filter((f) => sameFolder(f.name, DEFAULT_FOLDER)),
    ...list.filter((f) => !sameFolder(f.name, DEFAULT_FOLDER)).sort((a, b) => a.name.localeCompare(b.name)),
  ];
}
