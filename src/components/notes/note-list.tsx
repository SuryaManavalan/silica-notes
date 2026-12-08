"use client";

import { Apple, ArrowDownUp, Pin, Magnet } from "lucide-react";
import type { Note } from "@/lib/db";
import type { Ranked } from "@/lib/semantic/rank";
import { cn } from "@/lib/utils";
import { groupNotes, listDate, notePreview, noteTitle } from "./format";

function NoteRow({
  note,
  selected,
  onSelect,
  rel,
  ranked,
}: {
  note: Note;
  selected: boolean;
  onSelect: (id: string) => void;
  rel?: number | null;
  ranked?: boolean;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(note.id)}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "block w-full rounded-lg px-3 py-2.5 text-left transition-colors outline-none",
          "focus-visible:ring-2 focus-visible:ring-ring",
          selected ? "bg-primary text-primary-foreground" : "hover:bg-accent/60 active:bg-accent",
        )}
      >
        <div className="truncate text-[15px] leading-snug font-semibold">{noteTitle(note)}</div>
        <div
          className={cn(
            "mt-0.5 flex gap-2 truncate text-[13px]",
            selected ? "text-primary-foreground/85" : "text-muted-foreground",
          )}
        >
          <span className="flex shrink-0 items-center gap-1 font-medium">
            {note.source === "apple" && <Apple className="size-3" aria-label="From Apple Notes" />}
            {listDate(note.updatedAt)}
          </span>
          <span className="truncate">{notePreview(note)}</span>
        </div>
        {ranked && (
          <div
            className={cn("mt-2 h-1 overflow-hidden rounded-full", selected ? "bg-primary-foreground/25" : "bg-primary/10")}
            title={rel == null ? "Reading this note…" : `Closeness ${Math.round(rel * 100)}%`}
          >
            {rel != null ? (
              <div
                className={cn("h-full rounded-full", selected ? "bg-primary-foreground" : "bg-primary/70")}
                style={{ width: `${Math.max(4, rel * 100)}%` }}
              />
            ) : (
              <div className="h-full w-1/4 animate-pulse rounded-full bg-primary/30" />
            )}
          </div>
        )}
      </button>
    </li>
  );
}

export function NoteList({
  notes,
  ranked,
  selectedId,
  onSelect,
  query,
  farthest = false,
  onToggleOrder,
}: {
  notes: Note[];
  /** When set, show a single list ordered by meaning instead of date groups. */
  ranked?: Ranked[] | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  query: string;
  /** Ranked list order: farthest in meaning first instead of closest. */
  farthest?: boolean;
  onToggleOrder?: () => void;
}) {
  if (notes.length === 0) {
    return (
      <p className="px-6 py-16 text-center text-sm text-muted-foreground">
        {query ? `No results for “${query}”` : "No notes yet."}
      </p>
    );
  }

  const heading = "sticky top-0 z-10 flex items-center gap-1.5 bg-sidebar/95 px-3 py-1.5 text-xs font-semibold text-muted-foreground backdrop-blur";

  if (ranked) {
    return (
      <div className="px-2.5 pb-4">
        <section className="mt-1">
          <h2 className={heading}>
            <Magnet className="size-3 text-primary" />
            {farthest ? "Farthest in meaning" : "Closest in meaning"}
            {onToggleOrder && (
              <button
                type="button"
                onClick={onToggleOrder}
                className="ml-auto flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-primary hover:bg-primary/10"
                aria-label={farthest ? "Show closest first" : "Show farthest first"}
              >
                <ArrowDownUp className="size-3" />
                {farthest ? "Closest first" : "Farthest first"}
              </button>
            )}
          </h2>
          <ul className="divide-y divide-border/70">
            {ranked.map(({ note, rel }) => (
              <NoteRow
                key={note.id}
                note={note}
                rel={rel}
                ranked
                selected={note.id === selectedId}
                onSelect={onSelect}
              />
            ))}
          </ul>
        </section>
      </div>
    );
  }

  return (
    <div className="px-2.5 pb-4">
      {groupNotes(notes).map((group) => (
        <section key={group.label} className="mt-4 first:mt-1">
          <h2 className={heading}>
            {group.label === "Pinned" && <Pin className="size-3" />}
            {group.label}
          </h2>
          <ul className="divide-y divide-border/70">
            {group.notes.map((note) => (
              <NoteRow key={note.id} note={note} selected={note.id === selectedId} onSelect={onSelect} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
