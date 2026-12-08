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
  ChevronLeft,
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
import { deleteNote, resetSandbox, saveNote } from "@/app/actions/notes";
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
import { NoteList } from "./note-list";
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
}: {
  username: string;
  initialNotes: Note[];
  /** Dev sandbox (`/?dev=true`): sample notes, separate from the user's real notes. */
  sandbox?: boolean;
  /** The user has an Apple Notes sync key. */
  appleConnected?: boolean;
}) {
  const hydrated = useHydrated();
  const [notes, setNotes] = useState(initialNotes);
  const desktop = useIsDesktop();
  // `undefined` = nothing chosen yet: desktop opens the newest note (like Apple Notes), mobile shows the list.
  const [chosenId, setSelectedId] = useState<string | null | undefined>(undefined);
  const selectedId = chosenId === undefined ? (desktop ? (newest(notes)?.id ?? null) : null) : chosenId;
  const [justCreatedId, setJustCreatedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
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
    if (!q) return notes;
    return notes.filter((n) => `${n.title}\n${n.body}`.toLowerCase().includes(q));
  }, [notes, query]);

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
    if (bad) return { text: `Couldn’t work out that sort (${bad.error}).`, retry: bad.retry };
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
      await saveNote(id, { title: note.title, body: note.body, pinned: note.pinned }, sandbox);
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
      folder: null,
    };
    setNotes((ns) => [note, ...ns]);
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

  const togglePin = async () => {
    if (!selected) return;
    const pinned = !selected.pinned;
    setNotes((ns) => ns.map((n) => (n.id === selected.id ? { ...n, pinned } : n)));
    if (isEmpty(selected)) return; // saved along with its first content
    clearTimeout(timers.current.get(selected.id));
    timers.current.delete(selected.id);
    try {
      await saveNote(selected.id, { title: selected.title, body: selected.body, pinned }, sandbox);
    } catch {
      toast.error("Couldn’t update the note.");
    }
  };

  const handleDelete = async () => {
    if (!selected) return;
    const id = selected.id;
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);

    setNotes((ns) => ns.filter((n) => n.id !== id));
    setSelectedId(undefined);
    setConfirmDelete(false);
    try {
      await deleteNote(id);
      toast.success("Note deleted");
    } catch {
      toast.error("Couldn’t delete the note.");
    }
  };

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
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
        <header className="flex items-center gap-1 px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-1">
          <div className="flex items-center gap-2">
            <Logo className="h-7 text-primary" strokeWidth={2} />
            <h1 className="text-2xl font-bold tracking-tight">Notes</h1>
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
              selectedId={selectedId}
              onSelect={select}
              query={query}
            />
          )}
        </ScrollArea>

        <footer className="border-t px-4 py-2 pb-[max(env(safe-area-inset-bottom),0.5rem)] text-center text-xs text-muted-foreground">
          {notes.length === 1 ? "1 Note" : `${notes.length} Notes`}
        </footer>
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
              <IconButton label={selected.pinned ? "Unpin note" : "Pin note"} onClick={togglePin}>
                {selected.pinned ? <PinOff /> : <Pin />}
              </IconButton>
              <IconButton
                label="Delete note"
                onClick={() => (isEmpty(selected) ? handleDelete() : setConfirmDelete(true))}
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

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this note?</AlertDialogTitle>
            <AlertDialogDescription>
              “{selected ? noteTitle(selected) : ""}” will be permanently deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={handleDelete}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
