/// <reference lib="webworker" />
/**
 * Runs EmbeddingGemma 2 off the main thread, on WebGPU. Requests are processed one at a time.
 *
 * WebGPU only: every quantized export of this model embeds tokens with `GatherBlockQuantized`, which
 * onnxruntime-web's WASM backend has no kernel for; the unquantized exports (0.5–1 GB) are too heavy.
 */
import {
  AutoConfig,
  AutoModel,
  AutoTokenizer,
  env,
  mean_pooling,
  type PreTrainedModel,
  type PreTrainedTokenizer,
  type ProgressInfo,
  type Tensor,
} from "@huggingface/transformers";
import { MODEL_ID, MODEL_DTYPE, DIM } from "./shared";
import { WEBGPU_UNAVAILABLE, type LoadStage, type WorkerRequest, type WorkerResponse, type Device } from "./protocol";

env.allowLocalModels = false;

const post = (msg: WorkerResponse, transfer: Transferable[] = []) =>
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg, transfer);

const stage = (stage: LoadStage) => post({ type: "stage", stage });

/** Fails instead of hanging forever (seen with WebGPU adapters on some browsers). */
function timeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what} timed out`)), ms)),
  ]);
}

// Sum byte progress across every file being fetched. Once everything is in, the model is
// being set up on the GPU (inside from_pretrained), so say so.
const files = new Map<string, { loaded: number; total: number }>();
let sessionStageSent = false;
function onProgress(p: ProgressInfo) {
  if (p.status === "done") {
    const all = [...files.values()];
    if (!sessionStageSent && all.length && all.every((f) => f.loaded >= f.total)) {
      sessionStageSent = true;
      stage("session");
    }
    return;
  }
  if (p.status !== "progress") return;
  if (sessionStageSent) {
    sessionStageSent = false; // another file started after all; still downloading
    stage("download");
  }
  files.set(p.file, { loaded: p.loaded, total: p.total });
  let loaded = 0,
    total = 0;
  for (const f of files.values()) {
    loaded += f.loaded;
    total += f.total;
  }
  post({ type: "progress", progress: total ? (loaded / total) * 100 : 0, loaded, total });
}

type Loaded = { tokenizer: PreTrainedTokenizer; model: PreTrainedModel; device: Device };
let loaded: Loaded | null = null;
let tokenizer: PreTrainedTokenizer | null = null;

async function create(device: Device): Promise<Loaded> {
  stage("download");
  tokenizer ??= await AutoTokenizer.from_pretrained(MODEL_ID, { progress_callback: onProgress });
  // The model is multimodal. Dropping the vision/audio configs loads only the text model,
  // skipping ~300 MB of image and audio encoders we never use.
  const config = await AutoConfig.from_pretrained(MODEL_ID);
  const c = config as unknown as Record<string, unknown>;
  delete c.vision_config;
  delete c.audio_config;
  const model = await AutoModel.from_pretrained(MODEL_ID, {
    config,
    device,
    dtype: MODEL_DTYPE,
    progress_callback: onProgress,
  });
  stage("warmup");
  const result = { tokenizer, model, device };
  await run(result, "title: none | text: warm up"); // compiles GPU kernels; proves the device works
  return result;
}

async function run({ tokenizer, model }: Loaded, text: string) {
  const inputs = tokenizer([text], { padding: true, truncation: true });
  const out = (await model(inputs)) as Record<string, Tensor>;
  const pooled = out.sentence_embedding ?? mean_pooling(out.last_hidden_state, inputs.attention_mask);
  const t = pooled.normalize(2, -1);
  return Float32Array.from((t.data as Float32Array).subarray(0, DIM));
}

/** The download is large; ride out transient network failures. Finished files are cached, so retries resume. */
async function withRetry<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      console.warn(`[semantic] load attempt ${i} failed:`, err);
      // Only network-ish failures are worth retrying; a model/runtime error will just repeat.
      if (i >= attempts || /session|implementation|WebGPU/i.test(String(err))) throw err;
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
}

async function load() {
  if (loaded) return loaded;
  stage("gpu");
  const nav = navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } };
  const adapter = nav.gpu ? await timeout(nav.gpu.requestAdapter(), 15_000, "WebGPU").catch(() => null) : null;
  if (!adapter) throw new Error(WEBGPU_UNAVAILABLE);
  return (loaded = await withRetry(() => create("webgpu")));
}

async function embed(texts: string[]) {
  const m = await load();
  const out: Float32Array[] = [];
  for (const text of texts) out.push(await run(m, text)); // one at a time keeps GPU dispatches small
  return out;
}

let queue: Promise<unknown> = Promise.resolve();

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const req = e.data;
  queue = queue.then(async () => {
    try {
      if (req.type === "load") {
        const m = await load();
        post({ type: "ready", id: req.id, device: m.device });
      } else {
        const vectors = await embed(req.texts);
        post({ type: "result", id: req.id, vectors, device: loaded!.device }, vectors.map((v) => v.buffer));
      }
    } catch (err) {
      post({ type: "error", id: req.id, message: err instanceof Error ? err.message : String(err) });
    }
  });
};
