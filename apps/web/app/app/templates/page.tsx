"use client";
import type { Template } from "@docwright/api-client";
import { Alert, Button, Confirm, Dialog, Empty, Loading, TextField, toast } from "@docwright/ui";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { can, PageHeader, useSession } from "@/components/shell";
import { api, formatDate, message } from "@/lib/api";

export default function Templates() {
  const { org } = useSession();
  const router = useRouter();
  const list = useQuery({ queryKey: ["templates"], queryFn: () => api<{ data: Template[] }>("GET", "/templates") });
  const [using, setUsing] = useState<Template>();
  const [removing, setRemoving] = useState<Template>();
  const [title, setTitle] = useState("");
  const [people, setPeople] = useState<{ name: string; email: string }[]>([]);
  const [error, setError] = useState("");

  async function use(e: FormEvent) {
    e.preventDefault();
    try {
      const out = await api<{ id: string }>("POST", `/templates/${using!.id}/use`, { body: { title, recipients: people } });
      router.push(`/app/documents/${out.id}`);
    } catch (err) {
      setError(message(err));
    }
  }
  return (
    <>
      <PageHeader title="Templates" />
      {list.error ? <Alert onRetry={() => list.refetch()}>{message(list.error)}</Alert> : list.isPending ? <Loading /> : !list.data.data.length ? (
        <Empty title="No templates yet">Prepare a document with recipients and fields, then choose “Save as template”.</Empty>
      ) : (
        <ul className="divide-y divide-line rounded-3xl border border-line bg-surface shadow-lift">
          {list.data.data.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-medium">{t.name}</p>
                <p className="text-sm text-ink-soft">{t.pages.length} pages, {t.roles.length} recipients, {t.fields.length} fields. Saved {formatDate(t.created_at)}.</p>
              </div>
              <div className="flex gap-2">
                {can(org.role, "owner admin manager member") && <Button variant="primary" onClick={() => { setError(""); setUsing(t); setTitle(t.name); setPeople(t.roles.map(() => ({ name: "", email: "" }))); }}>Use template</Button>}
                {can(org.role, "owner admin manager") && <Button variant="ghost" onClick={() => setRemoving(t)}>Delete</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={!!using} onOpenChange={() => setUsing(undefined)} title="New document from template">
        <form onSubmit={use} className="space-y-4">
          {error && <Alert>{error}</Alert>}
          <TextField label="Document title" required value={title} onChange={(e) => setTitle(e.target.value)} />
          {using?.roles.map((r, i) => (
            <fieldset key={i} className="grid gap-2 sm:grid-cols-2">
              <legend className="mb-1 text-sm font-medium">{r.label}, step {r.signing_order}</legend>
              <TextField label="Name" required value={people[i]?.name ?? ""} onChange={(e) => setPeople((p) => p.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <TextField label="Email" type="email" required value={people[i]?.email ?? ""} onChange={(e) => setPeople((p) => p.map((x, j) => (j === i ? { ...x, email: e.target.value } : x)))} />
            </fieldset>
          ))}
          <Button type="submit" variant="primary">Create document</Button>
        </form>
      </Dialog>
      <Confirm open={!!removing} onOpenChange={() => setRemoving(undefined)} title="Delete this template?" description="Documents already made from it are not affected." action="Delete"
        onConfirm={async () => {
          try { await api("DELETE", `/templates/${removing!.id}`); toast("Template deleted"); list.refetch(); } catch (e) { toast(message(e)); }
          setRemoving(undefined);
        }} />
    </>
  );
}
