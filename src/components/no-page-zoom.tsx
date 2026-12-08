"use client";

import { useEffect } from "react";

/**
 * iOS Safari ignores `user-scalable=no`, so pinch-zoom is blocked here via its gesture events.
 * Blocking the default doesn't affect the semantic map, which zooms itself from pointer events.
 */
export function NoPageZoom() {
  useEffect(() => {
    const block = (e: Event) => e.preventDefault();
    const opts = { passive: false } as const;
    document.addEventListener("gesturestart", block, opts);
    document.addEventListener("gesturechange", block, opts);
    return () => {
      document.removeEventListener("gesturestart", block);
      document.removeEventListener("gesturechange", block);
    };
  }, []);
  return null;
}
