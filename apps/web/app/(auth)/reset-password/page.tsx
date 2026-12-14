"use client";
import { Alert, Button, TextField } from "@docwright/ui";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AuthCard } from "@/components/auth-card";
import { api, message } from "@/lib/api";

export default function Reset() {
  const [password, setPassword] = useState("");
  const [state, setState] = useState<{ ok?: boolean; error?: string; busy?: boolean }>({});
  async function submit(e: FormEvent) {
    e.preventDefault();
    setState({ busy: true });
    try {
      await api("POST", "/auth/reset-password", { body: { token: new URLSearchParams(location.search).get("token") ?? "", password } });
      setState({ ok: true });
    } catch (err) {
      setState({ error: message(err) });
    }
  }
  return (
    <AuthCard title="Choose a new password">
      {state.ok ? <Alert tone="good">Password changed. <Link className="text-leaf underline" href="/login">Sign in</Link></Alert> : (
        <form onSubmit={submit} className="space-y-4">
          {state.error && <Alert>{state.error}</Alert>}
          <TextField label="New password" type="password" minLength={10} required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Button type="submit" variant="primary" size="lg" busy={state.busy} className="w-full">Change password</Button>
        </form>
      )}
    </AuthCard>
  );
}
