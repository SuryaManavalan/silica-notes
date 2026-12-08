"use client";

import { useSyncExternalStore } from "react";
import { WEBGPU_UNAVAILABLE, type Device, type LoadStage, type WorkerRequest, type WorkerResponse } from "./protocol";

export type EmbedderStatus =
  | { state: "idle" }
  | { state: "loading"; stage: LoadStage; progress: number | null; loaded: number; total: number; since: number }
  | { state: "ready"; device: Device }
  | { state: "error"; message: string }
  /** The browser has no WebGPU, which the model needs. */
  | { state: "unsupported" };

/** One worker per tab, shared by every component. Created on first use. */
class Embedder {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>();
  private listeners = new Set<() => void>();
  status: EmbedderStatus = { state: "idle" };
  private loading: Promise<void> | null = null;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  private set(status: EmbedderStatus) {
    this.status = status;
    this.listeners.forEach((fn) => fn());
  }

  private send<T>(req: { type: "load" } | { type: "embed"; texts: string[] }): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: never) => void, reject });
      this.worker!.postMessage({ ...req, id } satisfies WorkerRequest);
    });
  }

  private onMessage = (e: MessageEvent<WorkerResponse>) => {
    const msg = e.data;
    if (msg.type === "stage") {
      if (this.status.state === "loading") this.set({ ...this.status, stage: msg.stage, since: Date.now() });
      return;
    }
    if (msg.type === "progress") {
      if (this.status.state === "loading")
        this.set({ ...this.status, progress: msg.progress, loaded: msg.loaded, total: msg.total });
      return;
    }
    const p = this.pending.get(msg.id);
    if (!p) return;
    this.pending.delete(msg.id);
    if (msg.type === "error") p.reject(new Error(msg.message));
    else if (msg.type === "ready") p.resolve(msg.device as never);
    else {
      if (this.status.state !== "ready" || this.status.device !== msg.device)
        this.set({ state: "ready", device: msg.device });
      p.resolve(msg.vectors as never);
    }
  };

  /** Downloads (first time) and initialises the model. Safe to call repeatedly. */
  load(): Promise<void> {
    if (this.loading) return this.loading;
    this.worker = new Worker(new URL("./embed.worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = this.onMessage;
    // A worker that fails to start (or crashes) never answers: fail the pending requests.
    this.worker.onerror = (e) => {
      e.preventDefault?.();
      this.failAll(`Worker error: ${e.message || "failed to start"}`);
    };
    this.worker.onmessageerror = () => this.failAll("Worker message error");
    this.set({ state: "loading", stage: "start", progress: null, loaded: 0, total: 0, since: Date.now() });
    this.loading = this.send<Device>({ type: "load" }).then(
      (device) => this.set({ state: "ready", device }),
      (err: Error) => {
        if (err.message === WEBGPU_UNAVAILABLE) this.set({ state: "unsupported" });
        else {
          console.warn("[semantic] model failed to load:", err.message);
          this.set({ state: "error", message: err.message });
        }
        this.worker?.terminate();
        this.worker = null;
        this.loading = null; // allow retry
        throw err;
      },
    );
    return this.loading;
  }

  private failAll(message: string) {
    const err = new Error(message);
    for (const p of this.pending.values()) p.reject(err);
    this.pending.clear();
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    await this.load();
    return this.send<Float32Array[]>({ type: "embed", texts });
  }
}

export const embedder = new Embedder();

export function useEmbedderStatus() {
  return useSyncExternalStore(
    embedder.subscribe,
    () => embedder.status,
    () => embedder.status,
  );
}
