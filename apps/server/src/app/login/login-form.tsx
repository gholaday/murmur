"use client";

import { useState } from "react";
import { apiPaths, MIN_PASSWORD, SHORT_PASSWORD } from "@murmur/shared/client";
import { AppIcon, EyeIcon, EyeOffIcon } from "@/web/icons";
import { IconButton } from "@/web/ui";

export function LoginForm({ setup }: { setup: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (setup && String(form.get("password")).length < MIN_PASSWORD) return setError(SHORT_PASSWORD);
    setBusy(true);
    setError(null);
    let res: Response;
    try {
      res = await fetch(setup ? apiPaths.setup : apiPaths.login, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: form.get("username"), password: form.get("password"), client: "web" }),
      });
    } catch {
      setError("Can't reach the server. Try again.");
      setBusy(false);
      return;
    }
    if (res.ok) {
      window.location.href = "/";
      return;
    }
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    setError(body?.error ?? "Couldn't sign in. Try again.");
    setBusy(false);
  }

  return (
    <form className="login" onSubmit={onSubmit}>
      <div className="login-head">
        <AppIcon size={56} />
        <h1>{setup ? "Create your admin account" : "Sign in to Murmur"}</h1>
      </div>
      <label className="label">
        Username
        <input className="input" name="username" autoComplete="username" required />
      </label>
      <label className="label">
        Password
        <span className="input-with-button">
          <input
            className="input"
            name="password"
            type={shown ? "text" : "password"}
            autoComplete={setup ? "new-password" : "current-password"}
            required
          />
          <IconButton label={shown ? "Hide password" : "Show password"} onClick={() => setShown((s) => !s)}>
            {shown ? <EyeOffIcon size={20} /> : <EyeIcon size={20} />}
          </IconButton>
        </span>
      </label>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button className="btn btn-primary btn-big" type="submit" disabled={busy}>
        {setup ? "Create account" : "Sign in"}
      </button>
    </form>
  );
}
