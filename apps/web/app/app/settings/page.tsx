"use client";
import { Alert, Button, Dialog, Field, TextField, toast } from "@docwright/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { can, PageHeader, useSession } from "@/components/shell";
import { api, formatDate, message } from "@/lib/api";

interface OrgSettings { name: string; brand_color: string; allowed_embed_origins: string[] }
interface SessionRow { id: string; ip: string; user_agent: string; created_at: string; current: boolean }

export default function Settings() {
  const { user, org } = useSession();
  const qc = useQueryClient();
  const [error, setError] = useState("");
  const [name, setName] = useState(user.name);
  const sessions = useQuery({ queryKey: ["sessions"], queryFn: () => api<{ data: SessionRow[] }>("GET", "/users/me/sessions") });
  const settings = useQuery({ queryKey: ["organization"], enabled: can(org.role, "owner admin"), queryFn: () => api<OrgSettings>("GET", "/organization") });
  const [form, setForm] = useState<{ name: string; brand_color: string; origins: string }>();
  useEffect(() => {
    if (settings.data) setForm({ name: settings.data.name, brand_color: settings.data.brand_color, origins: settings.data.allowed_embed_origins.join("\n") });
  }, [settings.data]);
  const [mfa, setMfa] = useState<{ secret?: string; uri?: string; codes?: string[]; disable?: boolean }>();
  const [code, setCode] = useState("");

  async function run(fn: () => Promise<unknown>, ok?: string) {
    setError("");
    try { await fn(); if (ok) toast(ok); } catch (e) { setError(message(e)); }
  }
  const submitMfa = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (mfa?.disable) {
        await api("POST", "/auth/mfa/disable", { body: { password: code } });
        setMfa(undefined);
        toast("Two-step sign-in turned off");
      } else {
        const out = await api<{ recovery_codes: string[] }>("POST", "/auth/mfa/enable", { body: { code } });
        setMfa({ codes: out.recovery_codes });
      }
      setCode("");
      qc.invalidateQueries({ queryKey: ["me"] });
    });
  };

  return (
    <>
      <PageHeader title="Settings" />
      <div className="max-w-2xl space-y-5">
        {error && <Alert>{error}</Alert>}
        <form className="space-y-3 rounded-3xl border border-line bg-surface p-6 shadow-lift" onSubmit={(e) => { e.preventDefault(); run(async () => { await api("PATCH", "/users/me", { body: { name } }); qc.invalidateQueries({ queryKey: ["me"] }); }, "Profile saved"); }}>
          <h2 className="display text-xl font-semibold">Your profile</h2>
          <TextField label="Name" required value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit">Save profile</Button>
        </form>
        <section className="rounded-3xl border border-line bg-surface p-6 shadow-lift">
          <h2 className="display text-xl font-semibold">Two-step sign-in</h2>
          <p className="mb-3 text-sm text-ink-soft">{user.mfa_enabled ? "On. Signing in needs a code from your authenticator app." : "Off. Add a code from an authenticator app to your password."}</p>
          {user.mfa_enabled ? <Button variant="danger" onClick={() => setMfa({ disable: true })}>Turn off</Button>
            : <Button variant="primary" onClick={() => run(async () => setMfa(await api<{ secret: string; uri: string }>("POST", "/auth/mfa/setup")))}>Set up</Button>}
        </section>
        <section className="rounded-3xl border border-line bg-surface p-6 shadow-lift text-sm">
          <h2 className="display mb-3 text-xl font-semibold">Where you are signed in</h2>
          <ul className="divide-y divide-line">
            {sessions.data?.data.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0"><span className="block max-w-md truncate">{s.user_agent || "Unknown device"}</span><span className="text-ink-soft">{s.ip}, since {formatDate(s.created_at, true)}</span></span>
                {s.current ? <span className="text-seal">This device</span> : <Button variant="ghost" onClick={() => run(async () => { await api("DELETE", `/users/me/sessions/${s.id}`); sessions.refetch(); }, "Signed out")}>Sign out</Button>}
              </li>
            ))}
          </ul>
          <Button variant="danger" className="mt-3" onClick={() => run(async () => { await api("POST", "/auth/logout-all"); location.assign("/login"); })}>Sign out everywhere</Button>
        </section>
        {form && (
          <form className="space-y-3 rounded-3xl border border-line bg-surface p-6 shadow-lift" onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await api("PATCH", "/organization", { body: { name: form.name, brand_color: form.brand_color, allowed_embed_origins: form.origins.split(/\s+/).filter(Boolean) } });
              qc.invalidateQueries({ queryKey: ["orgs"] });
            }, "Organization saved");
          }}>
            <h2 className="display text-xl font-semibold">Organization</h2>
            <TextField label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <label className="flex items-center justify-between gap-3 text-sm font-medium">Brand colour shown to signers
              <input type="color" className="h-9 w-16 cursor-pointer rounded-md border border-line bg-surface p-1" value={form.brand_color} onChange={(e) => setForm({ ...form, brand_color: e.target.value })} />
            </label>
            <Field label="Sites allowed to embed signing" hint="One origin per line, such as https://app.example.com">
              {(a) => <textarea {...a} rows={3} value={form.origins} onChange={(e) => setForm({ ...form, origins: e.target.value })} />}
            </Field>
            <Button type="submit">Save organization</Button>
          </form>
        )}
      </div>
      <Dialog open={!!mfa} onOpenChange={() => { setMfa(undefined); setCode(""); }} title={mfa?.codes ? "Save your recovery codes" : mfa?.disable ? "Turn off two-step sign-in" : "Set up two-step sign-in"}>
        {mfa?.codes ? (
          <>
            <p className="mb-2 text-sm">Each code signs you in once if you lose your device. They are not shown again.</p>
            <pre className="select-all rounded-md bg-canvas p-3 font-mono text-xs">{mfa.codes.join("\n")}</pre>
          </>
        ) : (
          <form onSubmit={submitMfa} className="space-y-3">
            {mfa?.secret && (
              <p className="text-sm">Add this key to your authenticator app, or <a className="text-leaf underline" href={mfa.uri}>open it on this device</a>:<span className="mt-1 block select-all break-all rounded-md bg-canvas p-2 font-mono text-xs">{mfa.secret}</span></p>
            )}
            <TextField label={mfa?.disable ? "Your password" : "6-digit code from the app"} type={mfa?.disable ? "password" : "text"} required value={code} onChange={(e) => setCode(e.target.value)} />
            <Button type="submit" variant={mfa?.disable ? "danger" : "primary"}>{mfa?.disable ? "Turn off" : "Turn on"}</Button>
          </form>
        )}
      </Dialog>
    </>
  );
}
