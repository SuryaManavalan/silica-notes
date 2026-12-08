export const WEBGPU_UNAVAILABLE = "WEBGPU_UNAVAILABLE";

export type Device = "webgpu" | "wasm";

export type WorkerRequest = { id: number; type: "load" } | { id: number; type: "embed"; texts: string[] };

export type WorkerResponse =
  | { type: "progress"; progress: number; loaded: number; total: number }
  | { type: "ready"; id: number; device: Device }
  | { type: "result"; id: number; vectors: Float32Array[]; device: Device }
  | { type: "error"; id: number; message: string };
