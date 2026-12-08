"use client";

import { ArrowUpRight } from "lucide-react";
import type { Note } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { NoteEditor } from "./note-editor";
import { noteTitle } from "./format";

/** A note opened from the map: editable in place, without leaving the map. */
export function MapNoteDialog({
  note,
  onChange,
  onClose,
  onOpenInNotes,
}: {
  note: Note | null;
  onChange: (patch: { title?: string; body?: string }) => void;
  onClose: () => void;
  onOpenInNotes: () => void;
}) {
  return (
    <Dialog open={!!note} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogTitle className="sr-only">{note ? noteTitle(note) : "Note"}</DialogTitle>
        <DialogDescription className="sr-only">Edit this note without leaving the map.</DialogDescription>
        <div className="flex h-12 shrink-0 items-center border-b px-3 pr-12">
          <Button variant="ghost" size="sm" className="text-primary hover:text-primary" onClick={onOpenInNotes}>
            <ArrowUpRight />
            Open in notes
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto [&>div]:pb-8">
          {note && <NoteEditor key={note.id} note={note} onChange={onChange} autoFocus={false} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
