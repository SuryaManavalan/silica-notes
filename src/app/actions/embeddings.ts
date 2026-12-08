"use server";

import { db } from "@/lib/db";
import { getUser } from "@/lib/auth";
import { DIM, MODEL_KEY } from "@/lib/semantic/shared";

export type StoredEmbedding = { id: string; hash: string; vector: string /* base64 float32 */ };

async function userId() {
  const user = await getUser();
  if (!user) throw new Error("Not signed in");
  return user.id;
}

/** All of the user's embeddings for the current model. Fetched only when semantic sort is in use. */
export async function getEmbeddings(): Promise<StoredEmbedding[]> {
  const uid = await userId();
  const rows = db
    .prepare(
      `SELECT id, embedding_hash AS hash, embedding FROM notes
       WHERE user_id = ? AND embedding IS NOT NULL AND embedding_model = ?`,
    )
    .all(uid, MODEL_KEY) as { id: string; hash: string; embedding: Buffer }[];
  return rows.map((r) => ({ id: r.id, hash: r.hash, vector: r.embedding.toString("base64") }));
}

export async function saveEmbedding(id: string, hash: string, model: string, vector: string): Promise<void> {
  const uid = await userId();
  if (typeof id !== "string" || typeof hash !== "string" || hash.length > 32 || model !== MODEL_KEY) {
    throw new Error("Invalid embedding");
  }
  const buf = Buffer.from(String(vector), "base64");
  if (buf.length !== DIM * 4) throw new Error("Invalid embedding size");
  // No-op if the note hasn't been saved yet or belongs to someone else.
  db.prepare(
    "UPDATE notes SET embedding = ?, embedding_hash = ?, embedding_model = ? WHERE id = ? AND user_id = ?",
  ).run(buf, hash, model, id, uid);
}
