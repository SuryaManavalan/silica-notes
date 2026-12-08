"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Maximize, Minus, Plus, X } from "lucide-react";
import type { EmbedderStatus } from "@/lib/semantic/embedder";
import type { Point } from "@/lib/semantic/rank";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { AxisInput, SemanticStatus, type SemanticProblem } from "./semantic-panel";
import { notePreview, noteTitle } from "./format";

// World coordinates: the plotted area. Width is fixed; height follows the screen's aspect ratio so the
// plot fills a landscape laptop and a portrait phone alike.
const W = 1600;
const PAD = 110;
const MIN_K = 0.15;
// Cards stay a fixed size on screen, so deep zoom is useful for pulling apart tight clusters.
const MAX_K = 24;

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
  activeId,
  onOpen,
  onClose,
  axesReady,
  axesError,
  loadError,
  problem,
}: {
  points: Point[];
  total: number;
  /** Both axis descriptions have been turned into vectors. */
  axesReady: boolean;
  axesError: boolean;
  /** Stored note vectors couldn't be fetched. */
  loadError: boolean;
  problem: SemanticProblem;
  selectedId: string | null;
  xText: string;
  yText: string;
  setXText: (v: string) => void;
  setYText: (v: string) => void;
  status: EmbedderStatus;
  indexing: number;
  pending: boolean;
  /** Note open in the modal; Escape belongs to the modal while it's open. */
  activeId: string | null;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ tx: 0, ty: 0, k: 0.6 });
  const [H, setH] = useState(1000);
  const drag = useRef<{ x: number; y: number; tx: number; ty: number; moved: boolean; id: number } | null>(
    null,
  );
  const suppressClick = useRef(false);
  /** Once the user pans or zooms, stop auto-fitting (mobile browsers resize as the URL bar hides). */
  const userMoved = useRef(false);
  /** Two-finger touch pinch in progress (pointer events). */
  const pinch = useRef<{ dist: number; mid: { x: number; y: number }; view: View } | null>(null);

  const fit = useCallback(() => {
    const el = viewport.current;
    if (!el) return;
    userMoved.current = false;
    const { width, height } = el.getBoundingClientRect();
    if (!width || !height) return;
    const h = clamp((W * height) / width, 700, 3600);
    const k = clamp(Math.min(width / W, height / h) * 0.96, MIN_K, MAX_K);
    setH(h);
    setView({ k, tx: (width - W * k) / 2, ty: (height - h * k) / 2 });
  }, []);

  // Fit on open and on resize, until the user takes over.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (!userMoved.current) fit();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit]);

  // Escape closes the map.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !activeId) onClose();
    };
    // Capture phase on window runs before the modal's own Escape handler, so we still see it as open.
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [onClose, activeId]);

  /*
   * Wheel input:
   * - pinch (browsers report it as wheel + ctrlKey) or Ctrl/⌘ + scroll → zoom around the cursor
   * - trackpad two-finger scroll → pan
   * - mouse wheel → zoom (mice have no other way to zoom)
   * Trackpads send small, fractional or horizontal deltas; once we see one, treat the device as a
   * trackpad for the rest of the gesture so fast swipes with big deltas still pan.
   */
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    let trackpadUntil = 0;
    const zoomAt = (clientX: number, clientY: number, factor: number) => {
      const r = el.getBoundingClientRect();
      const mx = clientX - r.left,
        my = clientY - r.top;
      userMoved.current = true;
      setView((v) => {
        const k = clamp(v.k * factor, MIN_K, MAX_K);
        return { k, tx: mx - (mx - v.tx) * (k / v.k), ty: my - (my - v.ty) * (k / v.k) };
      });
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault(); // non-passive, so the page itself never scrolls
      const line = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
      const dx = e.deltaX * line,
        dy = e.deltaY * line;
      if (e.ctrlKey || e.metaKey) return zoomAt(e.clientX, e.clientY, Math.exp(-dy * 0.01));

      const now = performance.now();
      const trackpadLike =
        e.deltaMode === 0 && (dx !== 0 || !Number.isInteger(dy) || Math.abs(dy) < 50);
      if (trackpadLike) trackpadUntil = now + 400;
      if (now < trackpadUntil) {
        trackpadUntil = now + 400; // keep the gesture going through its momentum tail
        userMoved.current = true;
        setView((v) => ({ ...v, tx: v.tx - dx, ty: v.ty - dy }));
      } else {
        zoomAt(e.clientX, e.clientY, Math.exp(-dy * 0.0015));
      }
    };
    // Safari on macOS reports trackpad pinches as gesture events instead of ctrl+wheel.
    type GestureEvt = UIEvent & { scale: number; clientX: number; clientY: number };
    let lastScale = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      lastScale = 1;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      if (pinch.current) return; // iOS touch pinch: already handled by the pointer events
      const g = e as GestureEvt;
      zoomAt(g.clientX, g.clientY, g.scale / lastScale);
      lastScale = g.scale;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", onGestureStart);
    el.addEventListener("gesturechange", onGestureChange);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onGestureStart);
      el.removeEventListener("gesturechange", onGestureChange);
    };
  }, []);

  const zoomBy = (f: number) => {
    const el = viewport.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    userMoved.current = true;
    setView((v) => {
      const k = clamp(v.k * f, MIN_K, MAX_K);
      return {
        k,
        tx: width / 2 - (width / 2 - v.tx) * (k / v.k),
        ty: height / 2 - (height / 2 - v.ty) * (k / v.k),
      };
    });
  };

  /*
   * Pointer input (mouse, pen, touch):
   * - one pointer drags to pan; capture starts only once it moves, so taps/clicks on cards still work
   * - two touch points pinch-zoom around their midpoint and pan as the midpoint moves
   */
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  const local = (x: number, y: number) => {
    const r = viewport.current!.getBoundingClientRect();
    return { x: x - r.left, y: y - r.top };
  };
  const startPinch = () => {
    const [a, b] = [...pointers.current.values()];
    pinch.current = {
      dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      mid: local((a.x + b.x) / 2, (a.y + b.y) / 2),
      view,
    };
    drag.current = null;
    suppressClick.current = true;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      for (const id of pointers.current.keys()) viewport.current?.setPointerCapture(id);
      startPinch();
    } else if (pointers.current.size === 1) {
      suppressClick.current = false;
      drag.current = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty, moved: false, id: e.pointerId };
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const p = pinch.current;
    if (p && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const mid = local((a.x + b.x) / 2, (a.y + b.y) / 2);
      const k = clamp(p.view.k * (Math.hypot(a.x - b.x, a.y - b.y) / p.dist), MIN_K, MAX_K);
      // Keep the world point that started under the fingers' midpoint under it.
      const wx = (p.mid.x - p.view.tx) / p.view.k,
        wy = (p.mid.y - p.view.ty) / p.view.k;
      userMoved.current = true;
      setView({ k, tx: mid.x - wx * k, ty: mid.y - wy * k });
      return;
    }

    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    if (!d.moved) {
      d.moved = true;
      suppressClick.current = true;
      viewport.current?.setPointerCapture(d.id);
    }
    userMoved.current = true;
    setView((v) => ({ ...v, tx: d.tx + dx, ty: d.ty + dy }));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pinch.current) {
      if (pointers.current.size < 2) {
        pinch.current = null;
        // One finger still down: keep panning from where it is, without a jump.
        const [rest] = [...pointers.current.entries()];
        drag.current = rest
          ? { x: rest[1].x, y: rest[1].y, tx: view.tx, ty: view.ty, moved: true, id: rest[0] }
          : null;
      }
      return;
    }
    drag.current = null;
  };

  const { tx, ty, k } = view;
  const ready = xText.trim() && yText.trim();

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background" role="dialog" aria-label="Semantic map">
      <header className="flex shrink-0 items-start gap-2 border-b bg-sidebar px-3 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3 sm:gap-3 sm:px-4">
        <div className="hidden items-center gap-2 pt-1.5 sm:flex">
          <Logo className="h-6 text-primary" strokeWidth={2} />
          <span className="text-lg font-bold tracking-tight">Map</span>
        </div>
        <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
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
        {/* Zoom spreads positions apart; cards keep their size, like pins on a map. */}
        <div className="absolute inset-0">
          {/* Plot frame */}
          <div
            className="absolute rounded-xl border-2 border-dashed border-primary/25"
            style={{ left: tx + (PAD / 2) * k, top: ty + (PAD / 2) * k, width: (W - PAD) * k, height: (H - PAD) * k }}
          />
          {points.map(({ note, x, y }) => {
            const left = tx + (PAD + x * (W - 2 * PAD)) * k;
            const top = ty + (PAD + (1 - y) * (H - 2 * PAD)) * k;
            const selected = note.id === (activeId ?? selectedId);
            return (
              <button
                key={note.id}
                type="button"
                onClick={() => {
                  if (suppressClick.current) return;
                  onOpen(note.id);
                }}
                className={cn(
                  "absolute w-36 -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-card px-2.5 py-1.5 text-left shadow-sm sm:w-48 sm:px-3 sm:py-2",
                  "transition-shadow hover:z-10 hover:shadow-lg hover:ring-2 hover:ring-primary/60",
                  selected && "z-10 ring-2 ring-primary",
                )}
                style={{ left, top }}
              >
                <div className="truncate text-[13px] font-semibold sm:text-sm">{noteTitle(note)}</div>
                <div className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground sm:text-xs">{notePreview(note)}</div>
              </button>
            );
          })}
        </div>

        {/* Axis legends (fixed to the screen) */}
        {ready && (
          <>
            <div className="pointer-events-none absolute inset-x-0 bottom-[max(env(safe-area-inset-bottom),0.75rem)] flex justify-center">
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
              {!ready
                ? "Describe both axes to place your notes."
                : axesError
                  ? "Your device’s GPU hit a snag reading the axes. Tap Retry at the top right."
                  : loadError
                    ? "Couldn’t load your notes’ saved meanings. Close the map and retry."
                    : !axesReady
                      ? "Working out what your axes mean…"
                      : total
                        ? "Reading your notes…"
                        : "No notes to place yet."}
            </p>
          </div>
        ) : null}

        {/* Controls */}
        <div className="absolute right-3 bottom-[max(env(safe-area-inset-bottom),0.75rem)] flex flex-col items-end gap-2">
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
          <SemanticStatus status={status} indexing={indexing} pending={pending} problem={problem} />
          <p className="mt-1 text-[11px] text-muted-foreground">
            {points.length} of {total} notes placed
          </p>
        </div>
      </div>
    </div>
  );
}
