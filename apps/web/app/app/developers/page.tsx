"use client";
import type { ApiKey, Delivery, WebhookEndpoint } from "@docwright/api-client";
import { Alert, Button, Confirm, Dialog, Empty, inputClass, Loading, Status, TextField, toast, Checkbox } from "@docwright/ui";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { PageHeader } from "@/components/shell";
import { api, formatDate, message } from "@/lib/api";

const SCOPES = ["documents:read", "documents:write", "documents:send", "templates:read", "templates:write", "webhooks:manage", "audit:read"];

export default function Developers() {
  const keys = useQuery({ queryKey: ["keys"], queryFn: () => api<{ data: ApiKey[] }>("GET", "/api-keys") });
  const hooks = useQuery({ queryKey: ["hooks"], queryFn: () => api<{ data: WebhookEndpoint[] }>("GET", "/webhooks") });
  const [name, setName] = useState("");
  const [live, setLive] = useState(false);
  const [scopes, setScopes] = useState(["documents:read", "documents:write", "documents:send"]);
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState<{ title: string; value: string }>();
  const [revoking, setRevoking] = useState<ApiKey>();
  const [viewing, setViewing] = useState<string>();
  const [error, setError] = useState("");
  const deliveries = useQuery({ queryKey: ["deliveries", viewing], enabled: !!viewing, refetchInterval: 3000, queryFn: () => api<{ data: Delivery[] }>("GET", `/webhooks/${viewing}/deliveries`) });

  async function run(fn: () => Promise<unknown>, ok?: string) {
    setError("");
    try { await fn(); if (ok) toast(ok); } catch (e) { setError(message(e)); }
    keys.refetch();
    hooks.refetch();
  }
  const createKey = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const out = await api<{ secret: string }>("POST", "/api-keys", { body: { name, livemode: live, scopes } });
      setSecret({ title: "Your new API key", value: out.secret });
      setName("");
    });
  };
  const addHook = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const out = await api<{ secret: string }>("POST", "/webhooks", { body: { url, events: ["*"], livemode: live } });
      setSecret({ title: "Webhook signing secret", value: out.secret });
      setUrl("");
    });
  };

  return (
    <>
      <PageHeader title="Developers"><Link className="text-sm text-leaf underline" href="/developers">Read the API guide</Link></PageHeader>
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <label className="mb-4 flex items-center gap-2 text-sm"><Checkbox checked={live} onCheckedChange={(c) => setLive(c === true)} /> Create new keys and endpoints in live mode (otherwise test mode)</label>

      <section className="mb-8 rounded-3xl border border-line bg-surface p-6 shadow-lift">
        <h2 className="display mb-4 text-xl font-semibold">API keys</h2>
        <form onSubmit={createKey} className="mb-4 space-y-3">
          <TextField label="Key name" placeholder="Billing service" required value={name} onChange={(e) => setName(e.target.value)} />
          <fieldset className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <legend className="mb-1 font-medium">Allowed to</legend>
            {SCOPES.map((s) => <label key={s} className="flex items-center gap-2 rounded-full border border-line px-3 py-1.5 font-mono text-xs"><Checkbox className="size-4" checked={scopes.includes(s)} onCheckedChange={(c) => setScopes((l) => (c === true ? [...l, s] : l.filter((x) => x !== s)))} />{s}</label>)}
          </fieldset>
          <Button type="submit" variant="primary">Create key</Button>
        </form>
        {keys.isPending ? <Loading /> : !keys.data?.data.length ? <Empty title="No API keys" /> : (
          <ul className="divide-y divide-line text-sm">
            {keys.data.data.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div><p className="font-medium">{k.name} <span className="font-mono text-xs text-ink-soft">{k.prefix}…</span></p><p className="text-ink-soft">{k.livemode ? "Live" : "Test"}. {k.last_used_at ? `Last used ${formatDate(k.last_used_at, true)}` : "Never used"}.</p></div>
                <Button variant="danger" onClick={() => setRevoking(k)}>Revoke</Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-3xl border border-line bg-surface p-6 shadow-lift">
        <h2 className="display mb-4 text-xl font-semibold">Webhooks</h2>
        <form onSubmit={addHook} className="mb-4 flex flex-wrap gap-2">
          <input aria-label="Endpoint URL" type="url" required placeholder="https://example.com/hooks/docwright" className={`${inputClass} max-w-md`} value={url} onChange={(e) => setUrl(e.target.value)} />
          <Button type="submit" variant="primary">Add endpoint</Button>
        </form>
        {hooks.isPending ? <Loading /> : !hooks.data?.data.length ? <Empty title="No webhook endpoints">Add one to be told when documents are signed.</Empty> : (
          <ul className="divide-y divide-line text-sm">
            {hooks.data.data.map((h) => (
              <li key={h.id} className="py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0"><p className="truncate font-mono text-xs">{h.url}</p><p className="text-ink-soft">{h.livemode ? "Live" : "Test"}{h.failed_deliveries ? `. ${h.failed_deliveries} failed deliveries` : ""}</p></div>
                  <div className="flex flex-wrap gap-1">
                    <Button onClick={() => run(() => api("POST", `/webhooks/${h.id}/test`), "Test event queued")}>Send test</Button>
                    <Button onClick={() => setViewing(viewing === h.id ? undefined : h.id)} aria-expanded={viewing === h.id}>Deliveries</Button>
                    <Button onClick={() => run(async () => setSecret({ title: "New signing secret", value: (await api<{ secret: string }>("POST", `/webhooks/${h.id}/rotate-secret`)).secret }))}>Rotate secret</Button>
                    <Button variant="danger" onClick={() => run(() => api("DELETE", `/webhooks/${h.id}`), "Endpoint removed")}>Remove</Button>
                  </div>
                </div>
                {viewing === h.id && (
                  <ul className="mt-2 space-y-1 border-l-4 border-line pl-3">
                    {deliveries.data?.data.map((d) => (
                      <li key={d.id} className="flex flex-wrap items-center gap-3">
                        <span className="font-mono text-xs">{d.type}</span><Status value={d.status} />
                        <span className="text-ink-soft">{d.response_code ?? d.error ?? ""} after {d.attempts} attempts</span>
                        {d.status !== "succeeded" && <Button variant="ghost" onClick={() => run(() => api("POST", `/webhook-deliveries/${d.id}/retry`), "Retry queued")}>Retry</Button>}
                      </li>
                    ))}
                    {deliveries.data && !deliveries.data.data.length && <li className="text-ink-soft">Nothing delivered yet.</li>}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog open={!!secret} onOpenChange={() => setSecret(undefined)} title={secret?.title ?? ""} description="Copy it now. It is not shown again.">
        <p className="select-all break-all rounded-md bg-canvas p-3 font-mono text-xs">{secret?.value}</p>
        <div className="mt-4 flex justify-end"><Button variant="primary" onClick={() => navigator.clipboard.writeText(secret!.value).then(() => toast("Copied"))}>Copy</Button></div>
      </Dialog>
      <Confirm open={!!revoking} onOpenChange={() => setRevoking(undefined)} title={`Revoke ${revoking?.name}?`} description="Anything using this key stops working now." action="Revoke key"
        onConfirm={() => { run(() => api("DELETE", `/api-keys/${revoking!.id}`), "Key revoked"); setRevoking(undefined); }} />
    </>
  );
}
