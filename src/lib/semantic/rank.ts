import type { Note } from "@/lib/db";
import { dot } from "./shared";

type Vectors = Map<string, { vec: Float32Array }>;

export type Ranked = { note: Note; score: number | null; /** 0..1 across the list */ rel: number | null };

/** Closest to the axis first. Notes without an embedding yet go last. */
export function rankNotes(notes: Note[], vectors: Vectors, axis: Float32Array): Ranked[] {
  const scored = notes.map((note) => {
    const v = vectors.get(note.id)?.vec;
    return { note, score: v ? dot(axis, v) : null };
  });
  const vals = scored.flatMap((s) => (s.score === null ? [] : [s.score]));
  const min = Math.min(...vals),
    max = Math.max(...vals);
  return scored
    .map((s) => ({ ...s, rel: s.score === null ? null : max - min > 1e-6 ? (s.score - min) / (max - min) : 1 }))
    .sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity));
}

export type Point = { note: Note; x: number; y: number; sx: number; sy: number };

/**
 * Position = similarity to each axis. Raw cosine similarities bunch into a narrow band, so each
 * axis is stretched to fill 0..1 across the notes shown.
 */
export function projectNotes(notes: Note[], vectors: Vectors, xAxis: Float32Array, yAxis: Float32Array): Point[] {
  const raw = notes.flatMap((note) => {
    const v = vectors.get(note.id)?.vec;
    return v ? [{ note, sx: dot(xAxis, v), sy: dot(yAxis, v) }] : [];
  });
  const stretch = (vals: number[]) => {
    const min = Math.min(...vals),
      max = Math.max(...vals);
    return (v: number) => (max - min > 1e-6 ? (v - min) / (max - min) : 0.5);
  };
  const fx = stretch(raw.map((r) => r.sx)),
    fy = stretch(raw.map((r) => r.sy));
  return raw.map((r) => ({ ...r, x: fx(r.sx), y: fy(r.sy) }));
}
