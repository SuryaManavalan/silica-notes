export const WEBGPU_UNAVAILABLE = "WEBGPU_UNAVAILABLE";

export type Device = "webgpu" | "wasm";

export type WorkerRequest = { id: number; type: "load" } | { id: number; type: "embed"; texts: string[] };

/** Where loading is up to, so a slow or stuck step is visible (and reportable). */
export type LoadStage = "start" | "gpu" | "download" | "session" | "warmup";

export type WorkerResponse =
  | { type: "stage"; stage: LoadStage }
  | { type: "progress"; progress: number; loaded: number; total: number }
  | { type: "ready"; id: number; device: Device }
  | { type: "result"; id: number; vectors: Float32Array[]; device: Device }
  | { type: "error"; id: number; message: string };
