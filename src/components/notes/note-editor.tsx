"use client";

import { useLayoutEffect, useRef } from "react";
import type { Note } from "@/lib/db";
import { longDate } from "./format";

function autosize(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "0px";
  el.style.height = `${el.scrollHeight}px`;
}

export function NoteEditor({
  note,
  onChange,
  autoFocus,
}: {
  note: Note;
  onChange: (patch: { title?: string; body?: string }) => void;
  autoFocus: boolean;
}) {
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    autosize(titleRef.current);
    autosize(bodyRef.current);
  }, [note.title, note.body]);

  useLayoutEffect(() => {
    if (autoFocus) titleRef.current?.focus();
    const onResize = () => {
      autosize(titleRef.current);
      autosize(bodyRef.current);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [note.id, autoFocus]);

  return (
    <div
      className="mx-auto flex min-h-full w-full max-w-3xl cursor-text flex-col px-5 pt-3 pb-24 sm:px-10"
      onClick={(e) => {
        // Clicking blank space below the text focuses the end of the body.
        if (e.target === e.currentTarget) {
          const el = bodyRef.current!;
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
      }}
    >
      <p className="mb-4 text-center text-xs text-muted-foreground select-none">
        {longDate(note.updatedAt)}
        {note.source === "apple" && (
          <span title="Synced one-way from Apple Notes: edits made there replace this note">
            {" · From Apple Notes"}
          </span>
        )}
      </p>
      <textarea
        ref={titleRef}
        rows={1}
        value={note.title}
        placeholder="Title"
        aria-label="Note title"
        onChange={(e) => onChange({ title: e.target.value.replace(/\n/g, " ") })}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            const el = bodyRef.current!;
            el.focus();
            el.setSelectionRange(0, 0);
          }
        }}
        className="w-full resize-none overflow-hidden bg-transparent text-[28px] leading-tight font-bold tracking-tight outline-none placeholder:text-muted-foreground/50"
      />
      <textarea
        ref={bodyRef}
        value={note.body}
        placeholder="Start writing…"
        aria-label="Note body"
        onChange={(e) => onChange({ body: e.target.value })}
        onKeyDown={(e) => {
          // Backspace at the very start of the body jumps back to the title.
          const el = e.currentTarget;
          if (e.key === "Backspace" && el.selectionStart === 0 && el.selectionEnd === 0) {
            e.preventDefault();
            const t = titleRef.current!;
            t.focus();
            t.setSelectionRange(t.value.length, t.value.length);
          }
        }}
        className="mt-3 w-full resize-none overflow-hidden bg-transparent text-[16px] leading-relaxed outline-none placeholder:text-muted-foreground/50"
      />
    </div>
  );
}
