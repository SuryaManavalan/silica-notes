"use client";

import { useActionState, useState } from "react";
import { login, signup } from "@/app/actions/auth";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function AuthForm() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  // Controlled so values survive React's automatic form reset after an action returns an error.
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginState, loginAction, loginPending] = useActionState(login, undefined);
  const [signupState, signupAction, signupPending] = useActionState(signup, undefined);

  const isLogin = mode === "login";
  const state = isLogin ? loginState : signupState;
  const pending = isLogin ? loginPending : signupPending;

  return (
    <Card className="w-full max-w-sm shadow-xl shadow-primary/5">
      <CardHeader className="items-center text-center">
        <Logo className="mx-auto mb-3 h-14 text-primary" strokeWidth={2.5} />
        <CardTitle className="text-xl">Silica Notes</CardTitle>
        <CardDescription>
          {isLogin ? "Sign in to your notes." : "Create an account to get started."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={isLogin ? loginAction : signupAction} className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="username">Username</Label>
            <Input
              id="username"
              name="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              required
              className="h-10"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={isLogin ? "current-password" : "new-password"}
              required
              className="h-10"
            />
          </div>
          {state?.error && (
            <p role="alert" className="text-sm text-destructive">
              {state.error}
            </p>
          )}
          <Button type="submit" size="lg" className="h-10" disabled={pending}>
            {pending ? "One moment…" : isLogin ? "Sign in" : "Create account"}
          </Button>
        </form>
        <p className="mt-5 text-center text-sm text-muted-foreground">
          {isLogin ? "New here?" : "Already have an account?"}{" "}
          <button
            type="button"
            onClick={() => setMode(isLogin ? "signup" : "login")}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            {isLogin ? "Create an account" : "Sign in"}
          </button>
        </p>
      </CardContent>
    </Card>
  );
}
