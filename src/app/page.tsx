import { requireUser } from "@/lib/auth";
import { listNotes, seedSandbox } from "@/lib/db";
import { NotesApp } from "@/components/notes/notes-app";

export default async function Home({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  // `/?dev=true` opens a sandbox of sample notes, kept separate from the user's real notes.
  const { dev } = await searchParams;
  const sandbox = dev === "true" || dev === "1";
  if (sandbox) seedSandbox(user.id);
  const notes = listNotes(user.id, sandbox);
  return <NotesApp key={String(sandbox)} username={user.username} initialNotes={notes} sandbox={sandbox} />;
}
