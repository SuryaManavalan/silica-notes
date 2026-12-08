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

/**
 * Keeps an embedding for every note in `notes` (the notes in scope): loads stored vectors, then
 * re-embeds any note whose text changed since it was last embedded (each vector carries a hash of
 * the text it was made from) and saves the result back to the database.
 */
export function useSemanticIndex(notes: Note[]) {
  const enabled = useSyncExternalStore(enabledStore.subscribe, enabledStore.get, () => false);
  const status = useEmbedderStatus();
  const vectors = useRef(new Map<string, Entry>());
  const [version, bump] = useReducer((x: number) => x + 1, 0);
  const [storedLoaded, setStoredLoaded] = useState(false);
  /** Stored vectors couldn't be fetched. Never re-embed everything because of that. */
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, retryLoad] = useReducer((x: number) => x + 1, 0);
  const [indexing, setIndexing] = useState(0);

  const latest = useRef(notes);
  useEffect(() => {
    latest.current = notes;
  }, [notes]);

  // Turn on: start the model and pull stored vectors (with retries: it's a sizeable download).
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    embedder.load().catch(() => {});
    (async () => {
      for (let attempt = 1; ; attempt++) {
        try {
          const rows = await getEmbeddings();
          if (cancelled) return;
          for (const r of rows) vectors.current.set(r.id, { hash: r.hash, vec: dequantize(r.q, r.scale) });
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
  }, [enabled, loadAttempt]);

  const running = useRef(false);
  const hasRun = useRef(false);

  const reindex = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      for (;;) {
        const stale = latest.current
          .filter((n) => !isBlank(n) && vectors.current.get(n.id)?.hash !== noteHash(n))
          .sort((a, b) => b.updatedAt - a.updatedAt);
        setIndexing(stale.length);
        if (!stale.length) break;
        const note = stale[0];
        const hash = noteHash(note);
        const [vec] = await embedder.embed([docText(note)]);
        vectors.current.set(note.id, { hash, vec });
        bump();
        saveEmbedding(note.id, hash, MODEL_KEY, vecToBase64(vec)).catch(() => {});
      }
    } catch (err) {
      console.warn("[semantic] indexing stopped", err);
    } finally {
      running.current = false;
      setIndexing(0);
    }
  }, []);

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

  return {
    enabled,
    enable: enabledStore.set,
    status,
    vectors: vectors.current,
    version,
    indexing,
    loadError,
    retryLoad: () => {
      setLoadError(false);
      retryLoad();
    },
  };
}

const queryCache = new Map<string, Float32Array>();

/** Embeds a sort-axis input (debounced). Keeps the previous vector while a new one computes. */
export function useAxisVector(text: string, active: boolean) {
  const key = text.trim();
  const [result, setResult] = useState<{ key: string; vec: Float32Array } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!active || !key) return;
    let cancelled = false;
    const cached = queryCache.get(key);
    const t = setTimeout(
      async () => {
        try {
          const vec = cached ?? (await embedder.embed([queryText(key)]))[0];
          queryCache.set(key, vec);
          if (!cancelled) {
            setResult({ key, vec });
            setError(false);
          }
        } catch {
          if (!cancelled) setError(true);
        }
      },
      cached ? 0 : QUERY_DELAY,
    );
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [key, active]);

  return {
    vec: key && result ? result.vec : null,
    pending: !!key && active && result?.key !== key && !error,
    error: !!key && error,
  };
}
