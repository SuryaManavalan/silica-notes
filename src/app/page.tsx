import { requireUser } from "@/lib/auth";
import { listNotes } from "@/lib/db";
import { NotesApp } from "@/components/notes/notes-app";

export default async function Home() {
  const user = await requireUser();
  const notes = listNotes(user.id);
  return <NotesApp username={user.username} initialNotes={notes} />;
}
