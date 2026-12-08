# Silica Notes

A simple, elegant notes app in the style of Apple Notes. Next.js 16, shadcn/ui, SQLite.

```bash
npm install
npm run dev        # http://localhost:3000
```

- Notes and accounts are stored in `data/silicanotes.db` (created on first run; override with `DATABASE_PATH`).
- Auth: username + password (bcrypt), session token in an httpOnly cookie, 30-day expiry.
- Notes autosave as you type. Blank notes are discarded when you leave them.

## Semantic sort

Type anything (a word, a sentence, a paragraph) into **Sort by meaning** and your notes are ordered
by how close they are in meaning to it. On desktop, add a second axis to open a pannable **map**:
each note sits at (similarity to X, similarity to Y), with each axis stretched across your notes.

- Model: [EmbeddingGemma 2](https://huggingface.co/onnx-community/embeddinggemma-2-ONNX), text-only, 4-bit, via
  transformers.js in a Web Worker (`src/lib/semantic/`). Runs entirely in the browser; ~205 MB, downloaded on
  first use and cached by the browser.
- Requires **WebGPU** (recent Chrome, Edge, Safari). The quantized model uses an operator the WASM backend lacks.
- Embeddings (768-d float32) are stored in SQLite next to each note, with a hash of the text they were made from,
  so stale ones are recomputed automatically (e.g. after editing on another device).
- Notes use the model's document prompt (`title: … | text: …`); sort axes use its query prompt
  (`task: search result | query: …`).
