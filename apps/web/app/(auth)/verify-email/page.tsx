"use client";
import { Alert, Button } from "@docwright/ui";
import Link from "next/link";
import { useState } from "react";
import { AuthCard } from "@/components/auth-card";
import { api, message } from "@/lib/api";

export default function VerifyEmail() {
  const [state, setState] = useState<{ ok?: boolean; error?: string; busy?: boolean }>({});
  // A button, not an effect: mail scanners that open links must not consume it.
  async function confirm() {
    setState({ busy: true });
    try {
      await api("POST", "/auth/verify-email", { body: { token: new URLSearchParams(location.search).get("token") ?? "" } });
      setState({ ok: true });
    } catch (e) {
      setState({ error: message(e) });
    }
  }
  return (
    <AuthCard title="Confirm your email">
      {state.ok ? <Alert tone="good">Email confirmed. <Link className="text-leaf underline" href="/login">Sign in</Link></Alert> : (
        <div className="space-y-4">
          {state.error && <Alert>{state.error}</Alert>}
          <Button variant="primary" busy={state.busy} onClick={confirm} className="w-full">Confirm email address</Button>
        </div>
      )}
    </AuthCard>
  );
}
