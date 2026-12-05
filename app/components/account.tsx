"use client";

import { useState, type FormEvent } from "react";
import { LogIn, UserRoundPlus } from "lucide-react";

export type AccountMode = "login" | "signup";

export function AccountForm({ mode, choose, submit }: {
  mode: AccountMode; choose: (mode: AccountMode) => void;
  submit: (email: string, password: string) => Promise<void>;
}) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const signup = mode === "signup";

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setError("");
    setPending(true);
    try { await submit(String(fields.get("email")), String(fields.get("password"))); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Try again shortly."); }
    finally { setPending(false); }
  }

  return <form className="dialog-stack" onSubmit={save}>
    <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
    <label>Password {signup && <small>At least 8 characters</small>}
      <input name="password" type="password" autoComplete={signup ? "new-password" : "current-password"}
        minLength={signup ? 8 : undefined} maxLength={72} required />
    </label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="button button-primary wide" disabled={pending}>
      {signup ? <UserRoundPlus size={18} /> : <LogIn size={18} />}
      {pending ? "Please wait…" : signup ? "Sign up" : "Log in"}
    </button>
    <button className="text-link" type="button" disabled={pending} onClick={() => choose(signup ? "login" : "signup")}>
      {signup ? "Already have an account? Log in" : "New to PHILSA? Sign up"}
    </button>
  </form>;
}
