"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, destroySession } from "@/lib/auth";

export type AuthState = { error?: string } | undefined;

const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,32}$/;

function readForm(formData: FormData) {
  return {
    username: String(formData.get("username") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  };
}

export async function login(_: AuthState, formData: FormData): Promise<AuthState> {
  const { username, password } = readForm(formData);
  const user = db
    .prepare("SELECT id, password_hash FROM users WHERE username = ?")
    .get(username) as { id: number; password_hash: string } | undefined;

  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return { error: "Incorrect username or password." };
  }
  await createSession(user.id);
  redirect("/");
}

export async function signup(_: AuthState, formData: FormData): Promise<AuthState> {
  const { username, password } = readForm(formData);
  if (!USERNAME_RE.test(username)) {
    return { error: "Username must be 3–32 characters: letters, numbers, _ . -" };
  }
  if (password.length < 8) {
    return { error: "Password must be at least 8 characters." };
  }
  const exists = db.prepare("SELECT 1 FROM users WHERE username = ?").get(username);
  if (exists) return { error: "That username is taken." };

  const hash = await bcrypt.hash(password, 12);
  const { lastInsertRowid } = db
    .prepare("INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)")
    .run(username, hash, Date.now());
  await createSession(Number(lastInsertRowid));
  redirect("/");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}
