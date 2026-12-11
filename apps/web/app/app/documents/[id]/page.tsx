"use client";
import type { AuditEvent, DocDetail } from "@docwright/api-client";
import { Alert, Button, Confirm, Dialog, Loading, Status, TextField, toast } from "@docwright/ui";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { FieldEditor } from "@/components/field-editor";
import { PdfView } from "@/components/pdf-view";
import { RecipientsForm } from "@/components/recipients";
import { can, PageHeader, useSession } from "@/components/shell";
import { api, formatDate, message } from "@/lib/api";
import { pendingSave } from "@/lib/editor-store";

export default function DocumentPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { org } = useSession();
  const doc = useQuery({
    queryKey: ["document", id],
    queryFn: () => api<DocDetail>("GET", `/documents/${id}`),
    refetchInterval: (q) => ["processing", "sent", "partially_signed"].includes(q.state.data?.status ?? "") ? 3000 : false,
  });
  const d = doc.data;
  const done = d?.status === "completed";
  const preview = useQuery({
    queryKey: ["preview", id, done],
    enabled: !!d?.original_sha256,
    staleTime: 4 * 60_000,
    queryFn: () => api<{ url: string }>("GET", `/documents/${id}/download?kind=${done ? "completed" : "original"}&inline=1`),
  });
  const trail = useQuery({ queryKey: ["audit", id, d?.status], enabled: !!d, queryFn: () => api<{ data: AuditEvent[]; chain_intact: boolean }>("GET", `/documents/${id}/audit`) });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [ask, setAsk] = useState<"" | "void" | "delete" | "template">("");
  const [input, setInput] = useState("");

  if (doc.error) return <Alert onRetry={() => doc.refetch()}>{message(doc.error)}</Alert>;
  if (!d) return <Loading />;
  const write = can(org.role, "owner admin manager member");
  const open = d.status === "sent" || d.status === "partially_signed";

  async function run(name: string, fn: () => Promise<unknown>, ok?: string) {
    setBusy(name);
    setError("");
    try {
      await fn();
      if (ok) toast(ok);
      setAsk("");
      await doc.refetch();
    } catch (e) {
      setError(message(e));
      setAsk("");
    } finally {
      setBusy("");
    }
  }
  const download = (kind: string) => run(kind, async () => {
    const { url } = await api<{ url: string }>("GET", `/documents/${id}/download?kind=${kind}`);
    window.location.assign(url);
  });
  async function submitAsk(e: FormEvent) {
    e.preventDefault();
    if (ask === "void") await run("void", () => api("POST", `/documents/${id}/void`, { body: { reason: input } }), "Document voided");
    if (ask === "template") await run("template", () => api("POST", "/templates", { body: { name: input, document_id: id } }), "Template saved");
  }

  return (
    <>
      <p className="mb-2 text-sm"><Link className="text-pen underline" href="/app/documents">All documents</Link></p>
      <PageHeader title={d.title}>
        <Status value={d.status} />
        {write && d.status === "ready" && <Button variant="primary" busy={busy === "send"} onClick={() => run("send", async () => { await pendingSave.flush(); await api("POST", `/documents/${id}/send`); }, "Sent for signing")}>Send for signing</Button>}
        {write && open && <Button busy={busy === "resend"} onClick={() => run("resend", () => api("POST", `/documents/${id}/resend`), "Invitations resent")}>Resend invitations</Button>}
        {write && open && <Button variant="danger" onClick={() => { setInput(""); setAsk("void"); }}>Void</Button>}
        {done && <Button variant="primary" onClick={() => download("completed")}>Download signed PDF</Button>}
        {done && <Button onClick={() => download("certificate")}>Download certificate</Button>}
        {d.original_sha256 && can(org.role, "owner admin manager") && d.recipients.length > 0 && <Button onClick={() => { setInput(d.title); setAsk("template"); }}>Save as template</Button>}
        {write && d.original_sha256 && !open && <Button busy={busy === "copy"} onClick={() => run("copy", async () => router.push(`/app/documents/${(await api<{ id: string }>("POST", `/documents/${id}/duplicate`)).id}`))}>Duplicate</Button>}
        {write && !open && d.status !== "processing" && d.status !== "archived" && <Button variant="ghost" onClick={() => setAsk("delete")}>{d.sent_at ? "Archive" : "Delete"}</Button>}
      </PageHeader>
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {d.status === "processing" && <Alert tone="info">Checking the file. This usually takes a few seconds.</Alert>}
        {d.status === "failed" && <Alert>This file cannot be used: {d.failure_reason}. Upload a corrected PDF as a new document.</Alert>}
        {(d.status === "draft" || d.status === "upload_pending") && <Alert tone="info">The upload did not finish. Delete this draft and upload the file again.</Alert>}
        {d.livemode === false && <Alert tone="info">Test document. It has no legal effect.</Alert>}

        {d.status === "ready" && write ? (
          <>
            <RecipientsForm doc={d} onSaved={() => doc.refetch()} />
            <Options doc={d} onError={setError} onSaved={() => doc.refetch()} />
            {preview.data ? <FieldEditor doc={d} url={preview.data.url} /> : <Loading />}
          </>
        ) : (
          <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
            <div className="min-w-0">{preview.data ? <PdfView url={preview.data.url} /> : preview.error ? <Alert onRetry={() => preview.refetch()}>{message(preview.error)}</Alert> : d.original_sha256 ? <Loading /> : null}</div>
            <div className="space-y-4">
              <section className="rounded-lg bg-paper p-4 text-sm">
                <h2 className="mb-2 font-semibold">Recipients</h2>
                <ol className="space-y-3">
                  {d.recipients.map((r) => (
                    <li key={r.id}>
                      <p className="font-medium">{r.signing_order}. {r.name}</p>
                      <p className="truncate text-ink-soft">{r.email}</p>
                      <p>{r.role === "cc" ? "Gets a copy" : <Status value={r.status} />}</p>
                      {r.decline_reason && <p className="text-alert">“{r.decline_reason}”</p>}
                    </li>
                  ))}
                </ol>
              </section>
              {d.verification_id && (
                <section className="rounded-lg bg-paper p-4 text-sm">
                  <h2 className="font-semibold">Verification ID</h2>
                  <p className="break-all font-mono text-xs">{d.verification_id}</p>
                  <Link className="text-pen underline" href={`/verify?id=${d.verification_id}`}>Open public verification</Link>
                </section>
              )}
            </div>
          </div>
        )}

        <section className="rounded-lg bg-paper p-4">
          <h2 className="font-semibold">Activity</h2>
          {trail.data && <p className={`mb-3 text-sm ${trail.data.chain_intact ? "text-sealed" : "text-alert"}`}>{trail.data.chain_intact ? "Audit chain verified" : "Audit chain does not verify. Contact support."}</p>}
          <ol className="space-y-1.5 text-sm">
            {trail.data?.data.map((e) => (
              <li key={e.id} className="flex flex-wrap gap-x-3">
                <time className="w-44 shrink-0 text-ink-soft" dateTime={e.created_at}>{formatDate(e.created_at, true)}</time>
                <span>{e.action.replace(/[._]/g, " ")}</span>
                <span className="text-ink-soft">{e.actor_label}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <Dialog open={ask === "void" || ask === "template"} onOpenChange={() => setAsk("")} title={ask === "void" ? "Void this document" : "Save as template"}
        description={ask === "void" ? "Signing stops for everyone. This cannot be undone." : "Keeps the file, recipient roles and field positions."}>
        <form onSubmit={submitAsk} className="space-y-4">
          <TextField label={ask === "void" ? "Reason" : "Template name"} required value={input} onChange={(e) => setInput(e.target.value)} />
          <div className="flex justify-end"><Button type="submit" variant={ask === "void" ? "danger" : "primary"} busy={!!busy}>{ask === "void" ? "Void document" : "Save template"}</Button></div>
        </form>
      </Dialog>
      <Confirm open={ask === "delete"} onOpenChange={() => setAsk("")} title={d.sent_at ? "Archive this document?" : "Delete this document?"}
        description={d.sent_at ? "It leaves your lists. The record and audit trail are kept." : "The file is permanently removed."} action={d.sent_at ? "Archive" : "Delete"} busy={busy === "delete"}
        onConfirm={() => run("delete", async () => { await api("DELETE", `/documents/${id}`); router.push("/app/documents"); })} />
    </>
  );
}

function Options({ doc, onSaved, onError }: { doc: DocDetail; onSaved: () => void; onError: (m: string) => void }) {
  const [title, setTitle] = useState(doc.title);
  const [msg, setMsg] = useState(doc.message);
  const [days, setDays] = useState(doc.reminder_days);
  const [expires, setExpires] = useState(doc.expires_at?.slice(0, 10) ?? "");
  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      await api("PATCH", `/documents/${doc.id}`, { body: { title, message: msg, reminder_days: days, ...(expires ? { expires_at: new Date(expires + "T23:59:59").toISOString() } : {}) } });
      toast("Details saved");
      onSaved();
    } catch (err) {
      onError(message(err));
    }
  }
  return (
    <details className="rounded-lg bg-paper p-4">
      <summary className="cursor-pointer font-semibold">Message, expiry and reminders</summary>
      <form onSubmit={save} className="mt-3 grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-3"><TextField label="Title" required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="sm:col-span-3"><TextField label="Message to recipients" maxLength={2000} value={msg} onChange={(e) => setMsg(e.target.value)} /></div>
        <TextField label="Expires on" type="date" hint="Defaults to 30 days after sending." value={expires} onChange={(e) => setExpires(e.target.value)} />
        <TextField label="Remind every (days)" type="number" min={0} max={30} hint="0 turns reminders off." value={days} onChange={(e) => setDays(Number(e.target.value))} />
        <div className="self-center"><Button type="submit">Save details</Button></div>
      </form>
    </details>
  );
}
