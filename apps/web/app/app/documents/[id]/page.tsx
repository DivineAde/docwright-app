"use client";
import type { AuditEvent, DocDetail } from "@docwright/api-client";
import { Alert, Avatar, Tabs, TabsContent, TabsList, TabsTrigger, Badge, Button, Confirm, Dialog, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Loading, Status, TextField, toast } from "@docwright/ui";
import { Ban, ChevronLeft, Copy, Download, FileCheck2, LayoutTemplate, MoreHorizontal, RotateCw, Send, Trash2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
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
  const [step, setStep] = useState("");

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

  const ready = d.status === "ready" && write;
  const stepValue = step || (d.recipients.length ? "fields" : "recipients");
  const activity = (
<section className="rounded-3xl border border-line bg-surface p-6 shadow-lift">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="display text-lg font-semibold">Activity</h2>
            {trail.data && <Badge tone={trail.data.chain_intact ? "good" : "bad"}>{trail.data.chain_intact ? "Audit chain verified" : "Audit chain does not verify. Contact support."}</Badge>}
          </div>
          <ol className="relative space-y-4 border-l border-line pl-6 text-sm">
            {trail.data?.data.map((e) => (
              <li key={e.id} className="relative">
                <span aria-hidden className="absolute -left-[1.8rem] top-1.5 size-2.5 rounded-full border-2 border-surface bg-primary" />
                <span className="block font-medium capitalize">{e.action.replace(/[._]/g, " ")}</span>
                <span className="block text-ink-soft"><time dateTime={e.created_at}>{formatDate(e.created_at, true)}</time>{e.actor_label ? ` by ${e.actor_label}` : ""}</span>
              </li>
            ))}
          </ol>
        </section>
  );
  const menu: { label: string; icon: ReactNode; run: () => void; danger?: boolean }[] = [];
  if (write && open) menu.push({ label: "Resend invitations", icon: <RotateCw />, run: () => run("resend", () => api("POST", `/documents/${id}/resend`), "Invitations resent") });
  if (done) menu.push({ label: "Download certificate", icon: <FileCheck2 />, run: () => download("certificate") });
  if (d.original_sha256 && can(org.role, "owner admin manager") && d.recipients.length > 0) menu.push({ label: "Save as template", icon: <LayoutTemplate />, run: () => { setInput(d.title); setAsk("template"); } });
  if (write && d.original_sha256 && !open) menu.push({ label: "Duplicate", icon: <Copy />, run: () => run("copy", async () => router.push(`/app/documents/${(await api<{ id: string }>("POST", `/documents/${id}/duplicate`)).id}`)) });
  if (write && open) menu.push({ label: "Void", icon: <Ban />, danger: true, run: () => { setInput(""); setAsk("void"); } });
  if (write && !open && d.status !== "processing" && d.status !== "archived") menu.push({ label: d.sent_at ? "Archive" : "Delete", icon: <Trash2 />, danger: true, run: () => setAsk("delete") });

  return (
    <>
      <Link className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-ink-soft hover:text-ink" href="/app/documents"><ChevronLeft className="size-4" /> All documents</Link>
      <PageHeader title={d.title}>
        <Status value={d.status} />
        {write && d.status === "ready" && <Button variant="primary" busy={busy === "send"} onClick={() => run("send", async () => { await pendingSave.flush(); await api("POST", `/documents/${id}/send`); }, "Sent for signing")}><Send /> Send for signing</Button>}
        {done && <Button variant="primary" onClick={() => download("completed")}><Download /> Download signed PDF</Button>}
        {menu.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="icon" aria-label="More actions"><MoreHorizontal /></Button></DropdownMenuTrigger>
            <DropdownMenuContent>
              {menu.map((m, i) => <DropdownMenuItem key={m.label} danger={m.danger} onSelect={m.run}>{m.icon} {m.label}</DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </PageHeader>
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {d.status === "processing" && <Alert tone="info">Checking the file. This usually takes a few seconds.</Alert>}
        {d.status === "failed" && <Alert>This file cannot be used: {d.failure_reason}. Upload a corrected PDF as a new document.</Alert>}
        {(d.status === "draft" || d.status === "upload_pending") && <Alert tone="info">The upload did not finish. Delete this draft and upload the file again.</Alert>}
        {d.livemode === false && <Alert tone="info">Test document. It has no legal effect.</Alert>}

        {ready ? (
          <Tabs value={stepValue} onValueChange={async (v) => { if (stepValue === "fields") { await pendingSave.flush(); await doc.refetch(); } setStep(v); }}>
            <TabsList className="mb-4 max-w-full overflow-x-auto" aria-label="Preparation steps">
              <TabsTrigger value="recipients">1. Recipients</TabsTrigger>
              <TabsTrigger value="fields">2. Place fields</TabsTrigger>
              <TabsTrigger value="details">3. Details</TabsTrigger>
              <TabsTrigger value="history">History</TabsTrigger>
            </TabsList>
            <TabsContent value="recipients" className="outline-none"><RecipientsForm doc={d} onSaved={() => { doc.refetch(); setStep("fields"); }} /></TabsContent>
            <TabsContent value="fields" className="outline-none lg:h-[calc(100dvh-17rem)] lg:min-h-[34rem]">
              {preview.data ? <FieldEditor doc={d} url={preview.data.url} /> : <Loading />}
            </TabsContent>
            <TabsContent value="details" className="outline-none"><Options doc={d} onError={setError} onSaved={() => { doc.refetch(); }} /></TabsContent>
            <TabsContent value="history" className="outline-none">{activity}</TabsContent>
          </Tabs>
        ) : (
          <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
            <div className="min-w-0">{preview.data ? <PdfView url={preview.data.url} /> : preview.error ? <Alert onRetry={() => preview.refetch()}>{message(preview.error)}</Alert> : d.original_sha256 ? <Loading /> : null}</div>
            <div className="space-y-4">
              <section className="rounded-3xl border border-line bg-surface p-6 shadow-lift text-sm">
                <h2 className="display mb-4 text-lg font-semibold">Recipients</h2>
                <ol className="space-y-3">
                  {d.recipients.map((r) => (
                    <li key={r.id} className="flex items-start gap-3">
                      <Avatar name={r.name || r.email} className="mt-0.5" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{r.name} <span className="font-normal text-ink-soft">step {r.signing_order}</span></span>
                        <span className="block truncate text-ink-soft">{r.email}</span>
                        <span className="mt-1.5 block">{r.role === "cc" ? <Badge>Gets a copy</Badge> : <Status value={r.status} />}</span>
                        {r.decline_reason && <span className="mt-1 block text-danger">“{r.decline_reason}”</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
              {d.verification_id && (
                <section className="rounded-3xl border border-line bg-surface p-6 shadow-lift text-sm">
                  <h2 className="display mb-2 text-lg font-semibold">Verification ID</h2>
                  <p className="break-all font-mono text-xs">{d.verification_id}</p>
                  <Link className="text-leaf underline" href={`/verify?id=${d.verification_id}`}>Open public verification</Link>
                </section>
              )}
            </div>
          </div>
        )}

        {!ready && activity}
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
    <section className="rounded-3xl border border-line bg-surface p-6 shadow-lift">
      <h2 className="display text-lg font-semibold">Message, expiry and reminders</h2>
      <form onSubmit={save} className="mt-3 grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-3"><TextField label="Title" required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="sm:col-span-3"><TextField label="Message to recipients" maxLength={2000} value={msg} onChange={(e) => setMsg(e.target.value)} /></div>
        <TextField label="Expires on" type="date" hint="Defaults to 30 days after sending." value={expires} onChange={(e) => setExpires(e.target.value)} />
        <TextField label="Remind every (days)" type="number" min={0} max={30} hint="0 turns reminders off." value={days} onChange={(e) => setDays(Number(e.target.value))} />
        <div className="self-center"><Button type="submit">Save details</Button></div>
      </form>
    </section>
  );
}
