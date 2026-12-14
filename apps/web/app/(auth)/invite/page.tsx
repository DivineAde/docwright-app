"use client";
import type { User } from "@docwright/api-client";
import { Alert, Button, Loading } from "@docwright/ui";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthCard } from "@/components/auth-card";
import { api, context, message } from "@/lib/api";

export default function Invite() {
  const router = useRouter();
  const [next, setNext] = useState("/invite");
  const [state, setState] = useState<{ error?: string; busy?: boolean }>({});
  useEffect(() => setNext("/invite" + location.search), []);
  const me = useQuery({ queryKey: ["me"], queryFn: () => api<User>("GET", "/users/me"), retry: false });
  async function accept() {
    setState({ busy: true });
    try {
      context.csrf = me.data!.csrf_token;
      const out = await api<{ organization_id: string }>("POST", "/invitations/accept", { body: { token: new URLSearchParams(location.search).get("token") ?? "" } });
      try { localStorage.setItem("dw-org", out.organization_id); } catch {}
      router.push("/app");
    } catch (e) {
      setState({ error: message(e) });
    }
  }
  return (
    <AuthCard title="Join the organization">
      {me.isPending ? <Loading /> : me.data ? (
        <div className="space-y-4">
          {state.error && <Alert>{state.error}</Alert>}
          <p className="text-sm text-ink-soft">You are signed in as {me.data.email}.</p>
          <Button variant="primary" busy={state.busy} onClick={accept} className="w-full">Accept invitation</Button>
        </div>
      ) : (
        <p className="text-sm">
          <Link className="text-leaf underline" href={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link> or{" "}
          <Link className="text-leaf underline" href="/register">register</Link> with the invited email address, then open the invitation again.
        </p>
      )}
    </AuthCard>
  );
}
