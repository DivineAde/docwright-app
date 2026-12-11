"use client";
import { Alert, Button, TextField } from "@docwright/ui";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AuthCard } from "@/components/auth-card";
import { api, message } from "@/lib/api";

export default function Forgot() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<{ ok?: string; error?: string; busy?: boolean }>({});
  async function submit(e: FormEvent) {
    e.preventDefault();
    setState({ busy: true });
    try {
      setState({ ok: (await api<{ message: string }>("POST", "/auth/forgot-password", { body: { email } })).message });
    } catch (err) {
      setState({ error: message(err) });
    }
  }
  return (
    <AuthCard title="Reset your password" footer={<Link className="text-pen underline" href="/login">Back to sign in</Link>}>
      {state.ok ? <Alert tone="good">{state.ok}</Alert> : (
        <form onSubmit={submit} className="space-y-4">
          {state.error && <Alert>{state.error}</Alert>}
          <TextField label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" variant="primary" busy={state.busy} className="w-full">Send reset link</Button>
        </form>
      )}
    </AuthCard>
  );
}
