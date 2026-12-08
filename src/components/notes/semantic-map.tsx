"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Maximize, Minus, Plus, X } from "lucide-react";
import type { EmbedderStatus } from "@/lib/semantic/embedder";
import type { Point } from "@/lib/semantic/rank";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { AxisInput, SemanticStatus } from "./semantic-panel";
import { notePreview, noteTitle } from "./format";

// World coordinates: the plotted area, independent of screen size.
const W = 1600;
const H = 1000;
const PAD = 110;
const MIN_K = 0.15;
const MAX_K = 4;

type View = { tx: number; ty: number; k: number };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function SemanticMap({
  points,
  total,
  selectedId,
  xText,
  yText,
  setXText,
  setYText,
  status,
  indexing,
  pending,
  onOpen,
  onClose,
}: {
  points: Point[];
  total: number;
  selectedId: string | null;
  xText: string;
  yText: string;
  setXText: (v: string) => void;
  setYText: (v: string) => void;
  status: EmbedderStatus;
  indexing: number;
  pending: boolean;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ tx: 0, ty: 0, k: 0.6 });
  const drag = useRef<{ x: number; y: number; tx: number; ty: number; moved: boolean; id: number } | null>(
    null,
  );
  const suppressClick = useRef(false);

  const fit = useCallback(() => {
    const el = viewport.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const k = clamp(Math.min(width / W, height / H) * 0.96, MIN_K, MAX_K);
    setView({ k, tx: (width - W * k) / 2, ty: (height - H * k) / 2 });
  }, []);

  // Fit on open and when the window resizes.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const ro = new ResizeObserver(() => fit());
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit]);

  // Escape closes the map.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Wheel / pinch zooms around the cursor (non-passive so the page doesn't scroll).
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left,
        my = e.clientY - r.top;
      setView((v) => {
        const k = clamp(v.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), MIN_K, MAX_K);
        return { k, tx: mx - (mx - v.tx) * (k / v.k), ty: my - (my - v.ty) * (k / v.k) };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const zoomBy = (f: number) => {
    const el = viewport.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    setView((v) => {
      const k = clamp(v.k * f, MIN_K, MAX_K);
      return {
        k,
        tx: width / 2 - (width / 2 - v.tx) * (k / v.k),
        ty: height / 2 - (height / 2 - v.ty) * (k / v.k),
      };
    });
  };

  // Drag to pan. Capture only once the pointer actually moves, so clicks on cards still work.
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty, moved: false, id: e.pointerId };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) {
      d.moved = true;
      viewport.current?.setPointerCapture(d.id);
    }
    setView((v) => ({ ...v, tx: d.tx + dx, ty: d.ty + dy }));
  };
  const onPointerUp = () => {
    suppressClick.current = !!drag.current?.moved;
    drag.current = null;
  };

  const { tx, ty, k } = view;
  const ready = xText.trim() && yText.trim();

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background" role="dialog" aria-label="Semantic map">
      <header className="flex shrink-0 items-start gap-3 border-b bg-sidebar px-4 py-3">
        <div className="flex items-center gap-2 pt-1.5">
          <Logo className="h-6 text-primary" strokeWidth={2} />
          <span className="text-lg font-bold tracking-tight">Map</span>
        </div>
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
          <div className="rounded-lg bg-muted ring-primary/40 focus-within:ring-2">
            <AxisInput value={xText} onChange={setXText} label="X" placeholder="Horizontal axis…" maxRows={3} />
          </div>
          <div className="rounded-lg bg-muted ring-primary/40 focus-within:ring-2">
            <AxisInput value={yText} onChange={setYText} label="Y" placeholder="Vertical axis…" maxRows={3} />
          </div>
        </div>
        <Button variant="ghost" size="icon" aria-label="Close map" onClick={onClose} className="mt-1">
          <X />
        </Button>
      </header>

      <div
        ref={viewport}
        className="blueprint-grid relative min-h-0 flex-1 cursor-grab touch-none overflow-hidden select-none active:cursor-grabbing"
        style={{
          backgroundSize: `${96 * k}px ${96 * k}px, ${96 * k}px ${96 * k}px, ${24 * k}px ${24 * k}px, ${24 * k}px ${24 * k}px`,
          backgroundPosition: `${tx}px ${ty}px`,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          className="absolute top-0 left-0 origin-top-left"
          style={{ width: W, height: H, transform: `translate(${tx}px, ${ty}px) scale(${k})` }}
        >
          {/* Plot frame */}
          <div
            className="absolute rounded-xl border-2 border-dashed border-primary/25"
            style={{ left: PAD / 2, top: PAD / 2, width: W - PAD, height: H - PAD }}
          />
          {points.map(({ note, x, y }) => {
            const left = PAD + x * (W - 2 * PAD);
            const top = PAD + (1 - y) * (H - 2 * PAD);
            const selected = note.id === selectedId;
            return (
              <button
                key={note.id}
                type="button"
                onClick={() => {
                  if (suppressClick.current) return;
                  onOpen(note.id);
                }}
                className={cn(
                  "absolute w-48 -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-card px-3 py-2 text-left shadow-sm",
                  "transition-shadow hover:z-10 hover:shadow-lg hover:ring-2 hover:ring-primary/60",
                  selected && "z-10 ring-2 ring-primary",
                )}
                style={{ left, top }}
              >
                <div className="truncate text-sm font-semibold">{noteTitle(note)}</div>
                <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{notePreview(note)}</div>
              </button>
            );
          })}
        </div>

        {/* Axis legends (fixed to the screen) */}
        {ready && (
          <>
            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
              <div className="flex max-w-[70%] items-center gap-2 rounded-full border bg-background/90 px-3 py-1 text-xs shadow-sm backdrop-blur">
                <span className="text-muted-foreground">less</span>
                <span className="text-primary">⟶</span>
                <span className="truncate font-medium">
                  <span className="mr-1 font-bold text-primary">X</span>“{xText.trim()}”
                </span>
                <span className="text-primary">⟶</span>
                <span className="text-muted-foreground">more</span>
              </div>
            </div>
            <div className="pointer-events-none absolute inset-y-0 left-3 flex items-center">
              <div className="flex max-h-[70vh] -rotate-180 items-center gap-2 rounded-full border bg-background/90 px-1 py-3 text-xs shadow-sm backdrop-blur [writing-mode:vertical-rl]">
                <span className="text-muted-foreground">less</span>
                <span className="text-primary">⟶</span>
                <span className="truncate font-medium">
                  <span className="mb-1.5 font-bold text-primary">Y</span>
                  {yText.trim()}
                </span>
                <span className="text-primary">⟶</span>
                <span className="text-muted-foreground">more</span>
              </div>
            </div>
          </>
        )}

        {!ready || points.length === 0 ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <p className="rounded-lg border bg-background/90 px-4 py-2 text-sm text-muted-foreground shadow-sm">
              {!ready ? "Describe both axes to place your notes." : total ? "Reading your notes…" : "No notes to place yet."}
            </p>
          </div>
        ) : null}

        {/* Controls */}
        <div className="absolute right-3 bottom-3 flex flex-col items-end gap-2">
          <div className="flex flex-col overflow-hidden rounded-lg border bg-background/90 shadow-sm backdrop-blur">
            <Button variant="ghost" size="icon" aria-label="Zoom in" onClick={() => zoomBy(1.25)}>
              <Plus />
            </Button>
            <Button variant="ghost" size="icon" aria-label="Zoom out" onClick={() => zoomBy(0.8)}>
              <Minus />
            </Button>
            <Button variant="ghost" size="icon" aria-label="Fit to screen" onClick={fit}>
              <Maximize />
            </Button>
          </div>
        </div>
        <div className="absolute top-3 right-3 rounded-lg border bg-background/90 px-3 py-2 shadow-sm backdrop-blur">
          <SemanticStatus status={status} indexing={indexing} pending={pending} />
          <p className="mt-1 text-[11px] text-muted-foreground">
            {points.length} of {total} notes placed
          </p>
        </div>
      </div>
    </div>
  );
}
