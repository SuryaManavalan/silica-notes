"use client";

import { useState } from "react";
import { Folder, FolderPlus, Inbox, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { DEFAULT_FOLDER, FOLDER_MAX, sameFolder } from "@/lib/folders";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type FolderInfo = { name: string; count: number };

/** Notes are dragged onto folders with this type (desktop). */
export const NOTE_DRAG_TYPE = "application/x-silica-note";

function FolderRow({
  icon,
  name,
  label = name,
  count,
  active,
  onSelect,
  onDropNote,
  menu,
}: {
  icon: React.ReactNode;
  name: string | null;
  label?: string | null;
  count: number;
  active: boolean;
  onSelect: () => void;
  onDropNote?: (noteId: string) => void;
  menu?: React.ReactNode;
}) {
  const [over, setOver] = useState(false);
  return (
    <li
      className={cn(
        "group flex items-center rounded-lg transition-colors",
        active ? "bg-primary text-primary-foreground" : "hover:bg-accent/60",
        over && !active && "bg-primary/15 ring-2 ring-primary/50",
      )}
      onDragOver={
        onDropNote
          ? (e) => {
              if (!e.dataTransfer.types.includes(NOTE_DRAG_TYPE)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              setOver(true);
            }
          : undefined
      }
      onDragLeave={() => setOver(false)}
      onDrop={
        onDropNote
          ? (e) => {
              setOver(false);
              const id = e.dataTransfer.getData(NOTE_DRAG_TYPE);
              if (id) {
                e.preventDefault();
                onDropNote(id);
              }
            }
          : undefined
      }
    >
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? "true" : undefined}
        className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2 text-left text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
      >
        <span className={cn("shrink-0", active ? "text-primary-foreground" : "text-primary")}>{icon}</span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className={cn("text-sm tabular-nums", active ? "text-primary-foreground/80" : "text-muted-foreground")}>
          {count}
        </span>
      </button>
      {menu}
    </li>
  );
}

/** "All Notes" plus every folder. Tapping a folder shows its notes; notes can be dropped on folders. */
export function FolderList({
  folders,
  total,
  current,
  onSelect,
  onNew,
  onRename,
  onDelete,
  onDropNote,
}: {
  folders: FolderInfo[];
  total: number;
  /** null = All Notes */
  current: string | null;
  onSelect: (folder: string | null) => void;
  onNew: () => void;
  onRename: (folder: string) => void;
  onDelete: (folder: string) => void;
  onDropNote: (noteId: string, folder: string) => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2.5 pb-2">
        <FolderRow
          icon={<Inbox className="size-[18px]" />}
          name={null}
          label="All Notes"
          count={total}
          active={current === null}
          onSelect={() => onSelect(null)}
        />
        {folders.map((f) => {
          const isDefault = sameFolder(f.name, DEFAULT_FOLDER);
          const active = current !== null && sameFolder(current, f.name);
          return (
            <FolderRow
              key={f.name}
              icon={<Folder className="size-[18px]" />}
              name={f.name}
              count={f.count}
              active={active}
              onSelect={() => onSelect(f.name)}
              onDropNote={(id) => onDropNote(id, f.name)}
              menu={
                !isDefault && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`${f.name} options`}
                        className={cn(
                          "mr-1 size-7 shrink-0 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 data-[state=open]:opacity-100",
                          active && "text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground",
                        )}
                      >
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => onRename(f.name)}>
                        <Pencil /> Rename
                      </DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onSelect={() => onDelete(f.name)}>
                        <Trash2 /> Delete folder
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )
              }
            />
          );
        })}
      </ul>
      <div className="border-t px-2.5 pt-2 pb-[max(env(safe-area-inset-bottom),0.5rem)]">
        <Button variant="ghost" className="w-full justify-start gap-2.5 text-primary hover:text-primary" onClick={onNew}>
          <FolderPlus className="size-[18px]" />
          New Folder
        </Button>
      </div>
    </div>
  );
}

/** Name prompt for creating or renaming a folder. */
export function FolderNameDialog({
  open,
  title,
  initial = "",
  action,
  existing,
  onSubmit,
  onOpenChange,
}: {
  open: boolean;
  title: string;
  initial?: string;
  action: string;
  existing: string[];
  onSubmit: (name: string) => void;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        {/* Keyed so the field resets each time the dialog opens. */}
        {open && (
          <NameForm
            key={initial + title}
            title={title}
            initial={initial}
            action={action}
            existing={existing}
            onSubmit={onSubmit}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function NameForm({
  title,
  initial,
  action,
  existing,
  onSubmit,
  onCancel,
}: {
  title: string;
  initial: string;
  action: string;
  existing: string[];
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial);
  const clean = name.trim();
  const taken =
    !!clean &&
    !sameFolder(clean, initial) &&
    (sameFolder(clean, DEFAULT_FOLDER) || existing.some((f) => sameFolder(f, clean)));
  const valid = !!clean && !taken && !sameFolder(clean, initial);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSubmit(clean);
      }}
      className="space-y-4"
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="sr-only">Folder name</DialogDescription>
      </DialogHeader>
      <Input
        autoFocus
        value={name}
        maxLength={FOLDER_MAX}
        onChange={(e) => setName(e.target.value)}
        placeholder="Folder name"
        aria-label="Folder name"
        className="h-10 text-base"
      />
      {taken && <p className="-mt-2 text-xs text-destructive">There’s already a folder with that name.</p>}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={!valid}>
          {action}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function DeleteFolderDialog({
  folder,
  count,
  onConfirm,
  onOpenChange,
}: {
  folder: string | null;
  count: number;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <AlertDialog open={!!folder} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{folder}”?</AlertDialogTitle>
          <AlertDialogDescription>
            {count
              ? `Its ${count} note${count === 1 ? "" : "s"} will move to ${DEFAULT_FOLDER}. No notes are deleted.`
              : "The folder is empty."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
