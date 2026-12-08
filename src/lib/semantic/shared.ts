/**
 * Semantic sort: shared between the worker, the client and the server.
 * Embeddings are computed in the browser (EmbeddingGemma 2 via transformers.js) and stored with notes.
 */

export const MODEL_ID = "onnx-community/embeddinggemma-2-ONNX";
/**
 * 4-bit weights. "q4f16" (half-precision activations) needs far less memory, which matters on
 * phones; it's used whenever the GPU supports 16-bit floats, else "q4". Both are the same model
 * and give interchangeable vectors, so they share one MODEL_KEY.
 */
export const MODEL_DTYPES = { f16: "q4f16", f32: "q4" } as const;
export const DIM = 768;
/** Stored with each embedding; change it to invalidate every stored vector. */
export const MODEL_KEY = `embeddinggemma-2/q4/${DIM}`;

/** Approx. 1.5k tokens: keeps each WebGPU dispatch well under the ~2.7k-token limit. */
const MAX_CHARS = 6000;

/** Note text in EmbeddingGemma's document format. */
export function docText(note: { title: string; body: string }) {
  const title = note.title.trim() || "none";
  return `title: ${title} | text: ${note.body}`.slice(0, MAX_CHARS);
}

/** Sort-axis text in EmbeddingGemma's retrieval-query format. */
export function queryText(input: string) {
  return `task: search result | query: ${input.trim()}`.slice(0, MAX_CHARS);
}

/** Fast 53-bit string hash (cyrb53), used to spot stale embeddings. */
export function hashText(str: string) {
  let h1 = 0xdeadbeef ^ 0,
    h2 = 0x41c6ce57 ^ 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export const noteHash = (note: { title: string; body: string }) => hashText(`${MODEL_KEY}\n${docText(note)}`);

/** Vectors are unit length, so the dot product is cosine similarity. */
export function dot(a: Float32Array, b: Float32Array) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

export function vecToBase64(v: Float32Array) {
  const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function base64ToVec(b64: string) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

/** Inverse of the server's int8 transport encoding, renormalised to unit length. */
export function dequantize(b64: string, scale: number) {
  const bin = atob(b64);
  const v = new Float32Array(bin.length);
  let norm = 0;
  for (let i = 0; i < bin.length; i++) {
    const b = bin.charCodeAt(i);
    v[i] = (b > 127 ? b - 256 : b) * scale;
    norm += v[i] * v[i];
  }
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= norm;
  return v;
}
