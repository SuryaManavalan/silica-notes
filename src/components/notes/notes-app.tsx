"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Apple,
  Check,
  ChevronLeft,
  Folder,
  FolderInput,
  FolderPlus,
  FlaskConical,
  LogOut,
  Pin,
  RefreshCw,
  PinOff,
  Search,
  SquarePen,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import type { Note } from "@/lib/db";
import { cn } from "@/lib/utils";
import { logout } from "@/app/actions/auth";
import {
  createFolder,
  deleteFolder,
  deleteNote,
  moveNote,
  renameFolder,
  resetSandbox,
  saveNote,
} from "@/app/actions/notes";
import { DEFAULT_FOLDER, folderKey, folderSummary, sameFolder } from "@/lib/folders";
import { fetchNotes } from "@/app/actions/sync";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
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
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { Logo } from "@/components/logo";
import { useAxisVector, useSemanticIndex } from "@/lib/semantic/use-semantic";
import { projectNotes, rankNotes } from "@/lib/semantic/rank";
import { NoteList, type NoteActions } from "./note-list";
import { DeleteFolderDialog, FolderList, FolderNameDialog } from "./folder-list";
import { SemanticPanel, type SemanticProblem } from "./semantic-panel";
import { ALL_NOTES, folderOptions, scopeFilter, type Scope } from "./scope";
import { SemanticMap } from "./semantic-map";
import { MapNoteDialog } from "./map-note-dialog";
import { NoteEditor } from "./note-editor";
import { noteTitle } from "./format";
import { AppleSyncDialog, shortcutRunUrl } from "./apple-sync-dialog";

const SAVE_DELAY = 400;
const isEmpty = (n: Note) => !n.title.trim() && !n.body.trim();
const DESKTOP_QUERY = "(min-width: 768px)";
const isDesktop = () => window.matchMedia(DESKTOP_QUERY).matches;

function useIsDesktop() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(DESKTOP_QUERY);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    isDesktop,
    () => false,
  );
}

const newest = (notes: Note[]) =>
  [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)[0];

/** True only after hydration: dates/grouping depend on the viewer's clock and timezone. */
function useHydrated() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

function IconButton({
  label,
  children,
  ...props
}: React.ComponentProps<typeof Button> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function NotesApp({
  username,
  initialNotes,
  sandbox = false,
  appleConnected = false,
  initialFolders = [],
}: {
  username: string;
  initialNotes: Note[];
  /** Dev sandbox (`/?dev=true`): sample notes, separate from the user's real notes. */
  sandbox?: boolean;
  /** The user has an Apple Notes sync key. */
  appleConnected?: boolean;
  /** Folders created in Silica (notes' folders are folders too). */
  initialFolders?: string[];
}) {
  const hydrated = useHydrated();
  const [notes, setNotes] = useState(initialNotes);

  // ── Folders ──────────────────────────────────────────────────
  const [createdFolders, setCreatedFolders] = useState(initialFolders);
  /** Folder being viewed; null = All Notes. */
  const [currentFolder, setCurrentFolder] = useState<string | null>(null);
  /** Phones and tablets: the folder list replaces the note list (desktop has a Folders column). */
  const [showFolders, setShowFolders] = useState(false);
  const [folderDialog, setFolderDialog] = useState<
    { mode: "new"; moveNoteId?: string } | { mode: "rename"; folder: string } | null
  >(null);
  const [deletingFolder, setDeletingFolder] = useState<string | null>(null);
  const folderInfos = useMemo(() => folderSummary(notes, createdFolders), [notes, createdFolders]);
  const folderNames = useMemo(() => folderInfos.map((f) => f.name), [folderInfos]);
  const visible = useMemo(
    () => (currentFolder === null ? notes : notes.filter((n) => sameFolder(folderKey(n), currentFolder))),
    [notes, currentFolder],
  );
  const listTitle = currentFolder ?? (folderNames.length > 1 ? "All Notes" : "Notes");
  const desktop = useIsDesktop();
  // `undefined` = nothing chosen yet: desktop opens the newest note (like Apple Notes), mobile shows the list.
  const [chosenId, setSelectedId] = useState<string | null | undefined>(undefined);
  const selectedId = chosenId === undefined ? (desktop ? (newest(visible)?.id ?? null) : null) : chosenId;
  const [justCreatedId, setJustCreatedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  /** Note waiting for delete confirmation. */
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [syncOpen, setSyncOpen] = useState(false);
  const [connected, setConnected] = useState(appleConnected);

  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  /** Notes whose save request is in flight. */
  const inflight = useRef(new Set<string>());
  const latest = useRef(notes);
  useLayoutEffect(() => {
    latest.current = notes;
  }, [notes]);

  // Warn before closing the tab with unsaved edits.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (timers.current.size) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  const selected = notes.find((n) => n.id === selectedId) ?? null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return visible;
    return visible.filter((n) => `${n.title}\n${n.body}`.toLowerCase().includes(q));
  }, [visible, query]);

  // ── Semantic sort ────────────────────────────────────────────
  /** Which notes semantic sort and the map work on (and which get read): a time window and folders. */
  const [scope, setScope] = useState<Scope>(ALL_NOTES);
  const inScope = useMemo(() => scopeFilter(scope), [scope]);
  const scopedNotes = useMemo(() => notes.filter(inScope), [notes, inScope]);
  const scopedFiltered = useMemo(() => filtered.filter(inScope), [filtered, inScope]);
  const folders = useMemo(() => folderOptions(notes), [notes]);
  /** Single-axis sort order: closest first, or farthest first. */
  const [farthest, setFarthest] = useState(false);
  const semantic = useSemanticIndex(scopedNotes);
  const [xText, setXTextRaw] = useState("");
  const [yText, setYText] = useState("");
  const [showY, setShowY] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  /** Note opened in a modal on top of the map. */
  const [mapNoteId, setMapNoteId] = useState<string | null>(null);
  const setXText = (v: string) => {
    setXTextRaw(v);
    if (v.trim() && !semantic.enabled) semantic.enable(); // first use: start the model
  };
  const xAxis = useAxisVector(xText, semantic.enabled);
  const yAxis = useAxisVector(yText, semantic.enabled && showY);
  const { vectors, version } = semantic;
  const problemFor = (axes: (typeof xAxis)[]): SemanticProblem => {
    const bad = axes.find((a) => a.error);
    if (bad) return { text: `Your device’s GPU hit a snag reading the axis (${bad.error}).`, retry: bad.retry };
    if (semantic.indexError)
      return { text: `Stopped reading notes (${semantic.indexError}).`, retry: semantic.retryIndex };
    return null;
  };

  const ranked = useMemo(
    () => {
      if (!xText.trim() || !xAxis.vec) return null;
      const r = rankNotes(scopedFiltered, vectors, xAxis.vec);
      if (!farthest) return r;
      // Farthest first; notes not read yet stay at the end either way.
      const scored = r.filter((x) => x.score !== null).reverse();
      return [...scored, ...r.filter((x) => x.score === null)];
    },
    // `version` changes whenever an embedding is added or updated.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scopedFiltered, xText, xAxis.vec, vectors, version, farthest],
  );
  const points = useMemo(
    () => (mapOpen && xAxis.vec && yAxis.vec ? projectNotes(scopedFiltered, vectors, xAxis.vec, yAxis.vec) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mapOpen, scopedFiltered, xAxis.vec, yAxis.vec, vectors, version],
  );

  // Coming back to the tab (e.g. from the Apple Notes shortcut, or another device): pick up
  // changes from the server, keeping any local edits that haven't been saved yet.
  const lastRefresh = useRef(0);
  useEffect(() => {
    lastRefresh.current = Date.now();
    const refresh = async () => {
      if (document.visibilityState !== "visible" || Date.now() - lastRefresh.current < 5_000) return;
      lastRefresh.current = Date.now();
      let fresh: Note[];
      try {
        fresh = await fetchNotes(sandbox);
      } catch {
        return;
      }
      const busy = (id: string) => timers.current.has(id) || inflight.current.has(id);
      setNotes((local) => {
        const byId = new Map(local.map((n) => [n.id, n]));
        const freshIds = new Set(fresh.map((n) => n.id));
        const merged = fresh.map((n) => (busy(n.id) ? (byId.get(n.id) ?? n) : n));
        // Client-only notes: just created (blank) or not saved yet.
        const pending = local.filter((n) => !freshIds.has(n.id) && (busy(n.id) || isEmpty(n)));
        return [...pending, ...merged];
      });
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [sandbox]);

  // Back from the "Sync to Silica" shortcut (`/?synced=1`): the page already has the new notes.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("synced") !== "1") return;
    url.searchParams.delete("synced");
    window.history.replaceState(null, "", url.pathname + url.search);
    toast.success("Apple Notes synced");
  }, []);

  const persist = useCallback(async (id: string) => {
    timers.current.delete(id);
    const note = latest.current.find((n) => n.id === id);
    if (!note) return;
    setSaving(true);
    inflight.current.add(id);
    try {
      await saveNote(id, { title: note.title, body: note.body, pinned: note.pinned, folder: note.folder }, sandbox);
    } catch {
      toast.error("Couldn’t save your note. Check your connection.");
    } finally {
      inflight.current.delete(id);
      if (timers.current.size === 0) setSaving(false);
    }
  }, [sandbox]);

  const scheduleSave = useCallback(
    (id: string) => {
      clearTimeout(timers.current.get(id));
      timers.current.set(id, setTimeout(() => persist(id), SAVE_DELAY));
    },
    [persist],
  );

  const flush = useCallback(
    (id: string) => {
      if (timers.current.has(id)) {
        clearTimeout(timers.current.get(id));
        void persist(id);
      }
    },
    [persist],
  );

  /** Leaving a note: save pending edits, and discard it if it was left blank. */
  const leave = useCallback(
    (id: string | null) => {
      if (!id) return;
      const note = latest.current.find((n) => n.id === id);
      if (note && isEmpty(note)) {
        clearTimeout(timers.current.get(id));
        timers.current.delete(id);
        setNotes((ns) => ns.filter((n) => n.id !== id));
        void deleteNote(id);
      } else {
        flush(id);
      }
    },
    [flush],
  );

  const select = (id: string | null) => {
    if (id === selectedId) return;
    leave(selectedId);
    setJustCreatedId(null);
    setSelectedId(id);
  };

  /** New notes live only on the client until they have content; the first save creates them. */
  const handleCreate = () => {
    if (selected && isEmpty(selected)) return; // already on a blank note
    leave(selectedId);
    setQuery("");
    const now = Date.now();
    const note: Note = {
      id: crypto.randomUUID(),
      title: "",
      body: "",
      pinned: false,
      createdAt: now,
      updatedAt: now,
      source: null,
      // New notes go in the folder being viewed.
      folder: currentFolder && !sameFolder(currentFolder, DEFAULT_FOLDER) ? currentFolder : null,
    };
    setNotes((ns) => [note, ...ns]);
    setShowFolders(false);
    setSelectedId(note.id);
    setJustCreatedId(note.id);
  };

  const editNote = (id: string, patch: { title?: string; body?: string }) => {
    setNotes((ns) => ns.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n)));
    scheduleSave(id);
  };
  const handleChange = (patch: { title?: string; body?: string }) => {
    if (selectedId) editNote(selectedId, patch);
  };

  const togglePin = async (id = selectedId) => {
    const note = latest.current.find((n) => n.id === id);
    if (!note) return;
    const pinned = !note.pinned;
    setNotes((ns) => ns.map((n) => (n.id === note.id ? { ...n, pinned } : n)));
    if (isEmpty(note)) return; // saved along with its first content
    clearTimeout(timers.current.get(note.id));
    timers.current.delete(note.id);
    try {
      await saveNote(note.id, { title: note.title, body: note.body, pinned }, sandbox);
    } catch {
      toast.error("Couldn’t update the note.");
    }
  };

  /** Blank notes go straight away; anything else asks first. */
  const requestDelete = (id: string) => {
    const note = latest.current.find((n) => n.id === id);
    if (!note) return;
    if (isEmpty(note)) void handleDelete(id);
    else setConfirmDeleteId(id);
  };

  const handleDelete = async (id = confirmDeleteId) => {
    if (!id) return;
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);

    setNotes((ns) => ns.filter((n) => n.id !== id));
    if (id === selectedId) setSelectedId(undefined);
    setConfirmDeleteId(null);
    try {
      await deleteNote(id);
      toast.success("Note deleted");
    } catch {
      toast.error("Couldn’t delete the note.");
    }
  };

  // ── Folder actions ───────────────────────────────────────────
  const openFolder = (folder: string | null) => {
    leave(selectedId);
    setCurrentFolder(folder);
    setShowFolders(false);
    setJustCreatedId(null);
    setSelectedId(undefined);
  };

  const moveTo = async (id: string, folder: string) => {
    const note = latest.current.find((n) => n.id === id);
    if (!note || sameFolder(folderKey(note), folder)) return;
    const stored = sameFolder(folder, DEFAULT_FOLDER) ? null : folder;
    setNotes((ns) => ns.map((n) => (n.id === id ? { ...n, folder: stored } : n)));
    if (isEmpty(note) && !timers.current.has(id)) return; // not saved yet: its first save carries the folder
    try {
      await moveNote(id, folder);
      toast.success(`Moved to ${folder}`);
    } catch {
      toast.error("Couldn’t move the note.");
    }
  };

  const addFolder = async (name: string, moveNoteId?: string) => {
    setFolderDialog(null);
    setCreatedFolders((fs) => (fs.some((f) => sameFolder(f, name)) ? fs : [...fs, name]));
    try {
      await createFolder(name);
      if (moveNoteId) await moveTo(moveNoteId, name);
      else toast.success(`Folder “${name}” created`);
    } catch {
      toast.error("Couldn’t create the folder.");
    }
  };

  const renameFolderTo = async (from: string, to: string) => {
    setFolderDialog(null);
    setCreatedFolders((fs) => [...fs.filter((f) => !sameFolder(f, from)), to]);
    setNotes((ns) => ns.map((n) => (n.folder && sameFolder(n.folder, from) ? { ...n, folder: to } : n)));
    if (currentFolder && sameFolder(currentFolder, from)) setCurrentFolder(to);
    try {
      await renameFolder(from, to);
    } catch {
      toast.error("Couldn’t rename the folder.");
    }
  };

  const removeFolder = async (name: string) => {
    setDeletingFolder(null);
    setCreatedFolders((fs) => fs.filter((f) => !sameFolder(f, name)));
    setNotes((ns) => ns.map((n) => (n.folder && sameFolder(n.folder, name) ? { ...n, folder: null } : n)));
    if (currentFolder && sameFolder(currentFolder, name)) setCurrentFolder(null);
    try {
      await deleteFolder(name);
      toast.success(`Folder “${name}” deleted`);
    } catch {
      toast.error("Couldn’t delete the folder.");
    }
  };

  const noteActions: NoteActions = {
    folders: folderNames,
    onPin: (id) => void togglePin(id),
    onMove: (id, f) => void moveTo(id, f),
    onMoveToNewFolder: (id) => setFolderDialog({ mode: "new", moveNoteId: id }),
    onDelete: requestDelete,
    showFolder: currentFolder === null && folderNames.length > 1,
  };

  const folderList = (
    <FolderList
      folders={folderInfos}
      total={notes.length}
      current={currentFolder}
      onSelect={openFolder}
      onNew={() => setFolderDialog({ mode: "new" })}
      onRename={(folder) => setFolderDialog({ mode: "rename", folder })}
      onDelete={setDeletingFolder}
      onDropNote={(id, f) => void moveTo(id, f)}
    />
  );

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      {/* ── Folders (desktop column) ───────────────────────────── */}
      {hydrated && (
        <nav className="hidden w-56 shrink-0 flex-col border-r bg-sidebar lg:flex" aria-label="Folders">
          <h2 className="px-5 pt-[max(env(safe-area-inset-top),1.1rem)] pb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Folders
          </h2>
          {folderList}
        </nav>
      )}

      {/* ── Notes list ─────────────────────────────────────────── */}
      <aside
        className={cn(
          "flex w-full flex-col border-r bg-sidebar md:w-80 lg:w-[22rem]",
          selected ? "hidden md:flex" : "flex",
        )}
      >
        {sandbox && (
          <div className="flex items-center gap-2 bg-primary px-4 py-1.5 pt-[max(env(safe-area-inset-top),0.375rem)] text-xs text-primary-foreground">
            <FlaskConical className="size-3.5 shrink-0" />
            <span className="font-medium">Dev sandbox</span>
            <span className="truncate opacity-80">sample notes</span>
            <button
              type="button"
              className="ml-auto font-medium underline-offset-2 hover:underline"
              onClick={async () => {
                await resetSandbox();
                window.location.reload();
              }}
            >
              Reset
            </button>
            <Link href="/" className="font-medium underline-offset-2 hover:underline">
              Exit
            </Link>
          </div>
        )}
        {!showFolders && hydrated && (
          <div className="-mb-1 px-2 pt-[max(env(safe-area-inset-top),0.25rem)] lg:hidden">
            <Button
              variant="ghost"
              size="sm"
              className="gap-0.5 px-1.5 text-[15px] text-primary hover:text-primary"
              onClick={() => {
                leave(selectedId);
                setShowFolders(true);
              }}
            >
              <ChevronLeft className="size-5" />
              Folders
            </Button>
          </div>
        )}
        <header
          className={cn(
            "flex items-center gap-1 px-4 pb-1",
            !showFolders && hydrated
              ? "pt-1 lg:pt-[max(env(safe-area-inset-top),0.75rem)]"
              : "pt-[max(env(safe-area-inset-top),0.75rem)]",
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            <Logo className="h-7 shrink-0 text-primary" strokeWidth={2} />
            <h1 className="truncate text-2xl font-bold tracking-tight">
              {showFolders ? (
                <>
                  <span className="lg:hidden">Folders</span>
                  <span className="hidden lg:inline">{listTitle}</span>
                </>
              ) : (
                listTitle
              )}
            </h1>
          </div>
          <div className="ml-auto flex items-center">
            <ThemeToggle />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Account"
                  className="rounded-full"
                >
                  <span className="flex size-6 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground uppercase">
                    {username[0]}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel className="truncate">{username}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {!sandbox && connected && (
                  <DropdownMenuItem asChild>
                    <a href={shortcutRunUrl()}>
                      <RefreshCw />
                      Sync Apple Notes
                    </a>
                  </DropdownMenuItem>
                )}
                {!sandbox && (
                  <DropdownMenuItem onSelect={() => setSyncOpen(true)}>
                    <Apple />
                    Apple Notes…
                  </DropdownMenuItem>
                )}
                {!sandbox && <DropdownMenuSeparator />}
                <DropdownMenuItem onSelect={() => void logout()}>
                  <LogOut />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <IconButton label="New note" onClick={handleCreate} className="text-primary hover:text-primary">
              <SquarePen className="size-[18px]" />
            </IconButton>
          </div>
        </header>

        {showFolders && <div className="flex min-h-0 flex-1 flex-col pt-2 lg:hidden">{folderList}</div>}

        <div className={cn("flex min-h-0 flex-1 flex-col", showFolders && "hidden lg:flex")}>
        <div className="px-4 pt-2 pb-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search notes"
              className="h-9 rounded-lg border-transparent bg-muted pl-8 shadow-none [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
          {hydrated && (
            <div className="mt-2">
              <SemanticPanel
                xText={xText}
                setXText={setXText}
                yText={yText}
                setYText={setYText}
                showY={showY}
                setShowY={setShowY}
                status={semantic.status}
                indexing={semantic.indexing}
                pending={xAxis.pending}
                loadError={semantic.loadError}
                onRetryLoad={semantic.retryLoad}
                problem={problemFor([xAxis])}
                scope={scope}
                setScope={setScope}
                folders={folders}
                inScope={scopedNotes.length}
                onOpenMap={() => setMapOpen(true)}
              />
            </div>
          )}
        </div>

        <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:!block">
          {hydrated && (
            <NoteList
              notes={filtered}
              ranked={ranked}
              farthest={farthest}
              onToggleOrder={() => setFarthest((f) => !f)}
              actions={noteActions}
              selectedId={selectedId}
              onSelect={select}
              query={query}
            />
          )}
        </ScrollArea>

        <footer className="border-t px-4 py-2 pb-[max(env(safe-area-inset-bottom),0.5rem)] text-center text-xs text-muted-foreground">
          {visible.length === 1 ? "1 Note" : `${visible.length} Notes`}
        </footer>
        </div>
      </aside>

      {/* ── Editor ────────────────────────────────────────────── */}
      <main className={cn("min-w-0 flex-1 flex-col", selected ? "flex" : "hidden md:flex")}>
        <header className="flex h-[calc(3.25rem+env(safe-area-inset-top))] shrink-0 items-center gap-1 px-2 pt-[env(safe-area-inset-top)] sm:px-3">
          <Button
            variant="ghost"
            className="-ml-1 gap-0.5 px-1.5 text-[15px] text-primary hover:text-primary md:hidden"
            onClick={() => select(null)}
          >
            <ChevronLeft className="size-5" />
            Notes
          </Button>
          <span
            className={cn(
              "ml-2 hidden text-xs text-muted-foreground transition-opacity md:inline",
              saving ? "opacity-100" : "opacity-0",
            )}
            aria-live="polite"
          >
            Saving…
          </span>
          {selected && (
            <div className="ml-auto flex items-center">
              <DropdownMenu>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label="Move to folder" className="text-muted-foreground hover:text-foreground">
                        <FolderInput />
                      </Button>
                    </DropdownMenuTrigger>
                  </TooltipTrigger>
                  <TooltipContent>Move to folder</TooltipContent>
                </Tooltip>
                <DropdownMenuContent align="end" className="max-h-80 w-52 overflow-y-auto">
                  <DropdownMenuLabel>Move to</DropdownMenuLabel>
                  {folderNames.map((f) => (
                    <DropdownMenuItem key={f} onSelect={() => void moveTo(selected.id, f)}>
                      {sameFolder(folderKey(selected), f) ? <Check /> : <Folder />}
                      <span className="truncate">{f}</span>
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => setFolderDialog({ mode: "new", moveNoteId: selected.id })}>
                    <FolderPlus />
                    New Folder…
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <IconButton label={selected.pinned ? "Unpin note" : "Pin note"} onClick={() => void togglePin()}>
                {selected.pinned ? <PinOff /> : <Pin />}
              </IconButton>
              <IconButton
                label="Delete note"
                onClick={() => requestDelete(selected.id)}
              >
                <Trash2 />
              </IconButton>
              <IconButton
                label="New note"
                onClick={handleCreate}
                className="text-primary hover:text-primary md:hidden"
              >
                <SquarePen />
              </IconButton>
            </div>
          )}
        </header>

        {selected && hydrated ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <NoteEditor
              key={selected.id}
              note={selected}
              onChange={handleChange}
              autoFocus={selected.id === justCreatedId}
            />
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground">
            <Logo className="h-14 text-primary/40" strokeWidth={2.5} />
            <p className="text-sm">
              {notes.length ? "Select a note" : "Create your first note"}
            </p>
            <Button variant="outline" size="sm" onClick={handleCreate}>
              <SquarePen />
              New note
            </Button>
          </div>
        )}
      </main>

      {mapOpen && (
        <SemanticMap
          points={points}
          total={scopedFiltered.filter((n) => !isEmpty(n)).length}
          axesReady={!!xAxis.vec && !!yAxis.vec}
          axesError={!!(xAxis.error || yAxis.error)}
          loadError={semantic.loadError}
          problem={problemFor([xAxis, yAxis])}
          selectedId={selectedId}
          xText={xText}
          yText={yText}
          setXText={setXText}
          setYText={setYText}
          status={semantic.status}
          indexing={semantic.indexing}
          pending={xAxis.pending || yAxis.pending}
          activeId={mapNoteId}
          onOpen={setMapNoteId}
          onClose={() => setMapOpen(false)}
        />
      )}

      <MapNoteDialog
        note={mapOpen ? (notes.find((n) => n.id === mapNoteId) ?? null) : null}
        onChange={(patch) => mapNoteId && editNote(mapNoteId, patch)}
        onClose={() => {
          if (mapNoteId) flush(mapNoteId);
          setMapNoteId(null);
        }}
        onOpenInNotes={() => {
          const id = mapNoteId!;
          setMapNoteId(null);
          setMapOpen(false);
          select(id);
        }}
      />

      {!sandbox && (
        <AppleSyncDialog open={syncOpen} onOpenChange={setSyncOpen} onConnectedChange={setConnected} />
      )}

      <AlertDialog open={!!confirmDeleteId} onOpenChange={(o) => !o && setConfirmDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this note?</AlertDialogTitle>
            <AlertDialogDescription>
              “{noteTitle(notes.find((n) => n.id === confirmDeleteId) ?? { title: "", body: "" })}” will be permanently
              deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => void handleDelete()}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <FolderNameDialog
        open={!!folderDialog}
        title={folderDialog?.mode === "rename" ? "Rename folder" : "New folder"}
        action={folderDialog?.mode === "rename" ? "Rename" : "Create"}
        initial={folderDialog?.mode === "rename" ? folderDialog.folder : ""}
        existing={folderNames}
        onOpenChange={(o) => !o && setFolderDialog(null)}
        onSubmit={(name) => {
          if (folderDialog?.mode === "rename") void renameFolderTo(folderDialog.folder, name);
          else void addFolder(name, folderDialog?.moveNoteId);
        }}
      />
      <DeleteFolderDialog
        folder={deletingFolder}
        count={deletingFolder ? notes.filter((n) => n.folder && sameFolder(n.folder, deletingFolder)).length : 0}
        onOpenChange={(o) => !o && setDeletingFolder(null)}
        onConfirm={() => deletingFolder && void removeFolder(deletingFolder)}
      />
    </div>
  );
}
