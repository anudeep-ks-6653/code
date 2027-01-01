"use client";

import { useActionState } from "react";
import { login, type LoginState } from "@/actions/auth";

export default function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, undefined);
  return (
    <form action={action}>
      <label htmlFor="username">Username</label>
      <input id="username" name="username" type="text" autoComplete="username" autoCapitalize="none" required />
      <label htmlFor="password">Password</label>
      <input id="password" name="password" type="password" autoComplete="current-password" required />
      {state?.error && (
        <p className="error" role="alert">
          {state.error}
        </p>
      )}
      <div className="row" style={{ marginTop: 16 }}>
        <button type="submit" className="primary" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </div>
    </form>
  );
}
