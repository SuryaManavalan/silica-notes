"use client";

import { useCallback, useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import type { Note } from "@/lib/db";
import { getEmbeddings, saveEmbedding } from "@/app/actions/embeddings";
import { embedder, useEmbedderStatus } from "./embedder";
import { MODEL_KEY, dequantize, docText, noteHash, queryText, vecToBase64 } from "./shared";

const STORAGE_KEY = "silica:semantic";
const REINDEX_DELAY = 2000;
const QUERY_DELAY = 450;

// ── "Has the user turned semantic sort on before?" (persists, so the cached model preloads next visit)
const enabledListeners = new Set<() => void>();
const enabledStore = {
  subscribe(fn: () => void) {
    enabledListeners.add(fn);
    return () => enabledListeners.delete(fn);
  },
  get: () => localStorage.getItem(STORAGE_KEY) === "1",
  set() {
    localStorage.setItem(STORAGE_KEY, "1");
    enabledListeners.forEach((fn) => fn());
  },
};

type Entry = { hash: string; vec: Float32Array };
const isBlank = (n: Note) => !n.title.trim() && !n.body.trim();
/** Phones have little GPU memory: they read only the start of long notes. */
const PHONE_MAX_CHARS = 1500;
const isPhone = () => window.matchMedia("(pointer: coarse)").matches;
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 160);

/**
 * Keeps an embedding for every note in `notes` (the notes in scope): loads stored vectors, then
 * re-embeds any note whose text changed since it was last embedded (each vector carries a hash of
 * the text it was made from) and saves the result back to the database.
 */
export function useSemanticIndex(notes: Note[]) {
  const enabled = useSyncExternalStore(enabledStore.subscribe, enabledStore.get, () => false);
  const status = useEmbedderStatus();
  /** One Map for the component's lifetime, mutated in place; `version` signals changes. */
  const [vectors] = useState(() => new Map<string, Entry>());
  const [version, bump] = useReducer((x: number) => x + 1, 0);
  const [storedLoaded, setStoredLoaded] = useState(false);
  /** Stored vectors couldn't be fetched. Never re-embed everything because of that. */
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, retryLoad] = useReducer((x: number) => x + 1, 0);
  const [indexing, setIndexing] = useState(0);
  /** Reading notes stopped after repeated failures; shown with a Retry. */
  const [indexError, setIndexError] = useState<string | null>(null);
  /** Notes that failed this session; skipped so one bad note can't block the rest. */
  const failed = useRef(new Set<string>());

  const latest = useRef(notes);
  useEffect(() => {
    latest.current = notes;
  }, [notes]);

  // Turn on: start the model and pull stored vectors (with retries: it's a sizeable download).
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    // Desktop: warm the model up in the background. Phones load it only when it's needed
    // (it's heavy for them), i.e. when there's something to sort or notes to read.
    if (window.matchMedia("(pointer: fine)").matches) embedder.load().catch(() => {});
    (async () => {
      for (let attempt = 1; ; attempt++) {
        try {
          const rows = await getEmbeddings();
          if (cancelled) return;
          for (const r of rows) vectors.set(r.id, { hash: r.hash, vec: dequantize(r.q, r.scale) });
          bump();
          setLoadError(false);
          setStoredLoaded(true);
          return;
        } catch (err) {
          console.warn(`[semantic] loading stored vectors failed (attempt ${attempt})`, err);
          if (attempt >= 3) {
            if (!cancelled) setLoadError(true);
            return;
          }
          await new Promise((r) => setTimeout(r, 1500 * attempt));
          if (cancelled) return;
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, loadAttempt, vectors]);

  const running = useRef(false);
  const hasRun = useRef(false);

  const reindex = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    let failures = 0;
    try {
      for (;;) {
        const stale = latest.current
          .filter((n) => !isBlank(n) && !failed.current.has(n.id) && vectors.get(n.id)?.hash !== noteHash(n))
          .sort((a, b) => b.updatedAt - a.updatedAt);
        setIndexing(stale.length);
        if (!stale.length) break;
        const note = stale[0];
        const hash = noteHash(note);
        const text = isPhone() ? docText(note).slice(0, PHONE_MAX_CHARS) : docText(note);
        try {
          const [vec] = await embedder.embed([text]);
          failures = 0;
          vectors.set(note.id, { hash, vec });
          bump();
          saveEmbedding(note.id, hash, MODEL_KEY, vecToBase64(vec)).catch(() => {});
        } catch (err) {
          console.warn("[semantic] couldn't read a note", err);
          failed.current.add(note.id);
          if (++failures >= 3) {
            setIndexError(errorText(err));
            break;
          }
        }
      }
    } finally {
      running.current = false;
      setIndexing(0);
    }
  }, [vectors]);

  // Re-embed after edits settle (immediately on first run, to backfill).
  const ready = enabled && storedLoaded && status.state === "ready";
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(
      () => {
        hasRun.current = true;
        void reindex();
      },
      hasRun.current ? REINDEX_DELAY : 0,
    );
    return () => clearTimeout(t);
  }, [ready, notes, reindex]);

  const retryIndex = useCallback(() => {
    failed.current.clear();
    setIndexError(null);
    void reindex();
  }, [reindex]);

  return {
    enabled,
    enable: enabledStore.set,
    status,
    vectors,
    version,
    indexing,
    indexError,
    retryIndex,
    loadError,
    retryLoad: () => {
      setLoadError(false);
      retryLoad();
    },
  };
}

const queryCache = new Map<string, Float32Array>();

/** Axis text is read in pieces of about this size, so any length fits in a phone's GPU memory. */
const AXIS_CHUNK = 1500;
const AXIS_ATTEMPTS = 3;

/** Splits long text at sentence or line ends into pieces of at most AXIS_CHUNK characters. */
function chunkText(text: string): string[] {
  if (text.length <= AXIS_CHUNK) return [text];
  const out: string[] = [];
  let cur = "";
  for (const part of text.split(/(?<=[.!?;:\n])\s+/)) {
    for (let i = 0; i < part.length; i += AXIS_CHUNK) {
      const piece = part.slice(i, i + AXIS_CHUNK);
      if (cur && cur.length + 1 + piece.length > AXIS_CHUNK) {
        out.push(cur);
        cur = piece;
      } else cur = cur ? `${cur} ${piece}` : piece;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/** Any text → one direction in meaning-space: long text is the length-weighted blend of its pieces. */
async function embedAxis(text: string): Promise<Float32Array> {
  const parts = chunkText(text);
  if (parts.length === 1) return (await embedder.embed([queryText(text)]))[0];
  const vecs = await embedder.embed(parts.map(queryText));
  const sum = new Float32Array(vecs[0].length);
  vecs.forEach((v, i) => v.forEach((x, j) => (sum[j] += x * parts[i].length)));
  const norm = Math.hypot(...sum) || 1;
  return sum.map((x) => x / norm);
}

/** Embeds a sort-axis input (debounced, retried). Keeps the previous vector while a new one computes. */
export function useAxisVector(text: string, active: boolean) {
  const key = text.trim();
  // Re-run when the model becomes ready (e.g. after "Try again" following a crash).
  const modelReady = useEmbedderStatus().state === "ready";
  const [result, setResult] = useState<{ key: string; vec: Float32Array } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, retry] = useReducer((x: number) => x + 1, 0);

  useEffect(() => {
    if (!active || !key) return;
    let cancelled = false;
    const cached = queryCache.get(key);
    const t = setTimeout(
      async () => {
        // A failure here is the device (usually GPU memory on phones), never the text: retry quietly.
        for (let i = 1; ; i++) {
          try {
            const vec = cached ?? (await embedAxis(key));
            queryCache.set(key, vec);
            if (!cancelled) {
              setResult({ key, vec });
              setError(null);
            }
            return;
          } catch (err) {
            console.warn(`[semantic] couldn't embed the sort text (attempt ${i})`, err);
            if (cancelled) return;
            if (i >= AXIS_ATTEMPTS) {
              setError(errorText(err));
              return;
            }
            await new Promise((r) => setTimeout(r, 800 * i));
            if (cancelled) return;
          }
        }
      },
      cached ? 0 : QUERY_DELAY,
    );
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [key, active, modelReady, attempt]);

  return {
    vec: key && result ? result.vec : null,
    pending: !!key && active && result?.key !== key && !error,
    error: key && active ? error : null,
    retry,
  };
}
