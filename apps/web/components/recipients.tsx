"use client";
import type { DocDetail, RecipientInput } from "@docwright/api-client";
import { Alert, Button, inputClass, toast } from "@docwright/ui";
import { Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api, message } from "@/lib/api";

type Row = RecipientInput & { key: string };
const row = (order: number): Row => ({ key: crypto.randomUUID(), name: "", email: "", role: "signer", signing_order: order, required: true, access_code: "" });

export function RecipientsForm({ doc, onSaved }: { doc: DocDetail; onSaved: () => void }) {
  const [rows, setRows] = useState<Row[]>(() => doc.recipients.length
    ? doc.recipients.map((r) => ({ key: r.id, id: r.id, name: r.name, email: r.email, role: r.role, signing_order: r.signing_order, required: r.required, access_code: "" }))
    : [row(1)]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key: string, patch: Partial<Row>) => setRows((l) => l.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const out = await api<DocDetail>("PUT", `/documents/${doc.id}/recipients`, { body: { recipients: rows.map(({ key: _, ...r }) => r) } });
      setRows((l) => l.map((r) => ({ ...r, id: out.recipients.find((x) => x.email === r.email.trim().toLowerCase())?.id, access_code: "" })));
      toast("Recipients saved");
      onSaved();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-3 rounded-lg bg-paper p-4">
      <div>
        <h2 className="font-semibold">Who needs to act</h2>
        <p className="text-sm text-ink-soft">People on the same step act at the same time. A higher step waits for the lower ones.</p>
      </div>
      {error && <Alert>{error}</Alert>}
      {rows.map((r, i) => (
        <fieldset key={r.key} className="grid items-center gap-2 border-t border-rule pt-3 sm:grid-cols-2 lg:grid-cols-[4.5rem_1fr_1.3fr_7.5rem_1fr_auto]">
          <legend className="sr-only">Recipient {i + 1}</legend>
          <label className="flex items-center gap-1 text-xs text-ink-soft">Step
            <input type="number" min={1} max={100} required className={inputClass} value={r.signing_order} onChange={(e) => set(r.key, { signing_order: Number(e.target.value) })} />
          </label>
          <input aria-label="Name" placeholder="Name" required className={inputClass} value={r.name} onChange={(e) => set(r.key, { name: e.target.value })} />
          <input aria-label="Email" placeholder="Email" type="email" required className={inputClass} value={r.email} onChange={(e) => set(r.key, { email: e.target.value })} />
          <select aria-label="Role" className={inputClass} value={r.role} onChange={(e) => set(r.key, { role: e.target.value })}>
            <option value="signer">Signs</option><option value="approver">Approves</option><option value="cc">Gets a copy</option>
          </select>
          <input aria-label="Access code (optional)" placeholder={doc.recipients.find((x) => x.id === r.id)?.has_access_code ? "Code set" : "Access code (optional)"} className={inputClass} value={r.access_code ?? ""} onChange={(e) => set(r.key, { access_code: e.target.value })} />
          <Button variant="ghost" aria-label={`Remove recipient ${i + 1}`} disabled={rows.length === 1} onClick={() => setRows((l) => l.filter((x) => x.key !== r.key))}><Trash2 size={15} /></Button>
          {r.role !== "cc" && (
            <label className="flex items-center gap-2 text-xs text-ink-soft sm:col-span-2">
              <input type="checkbox" checked={r.required === false} onChange={(e) => set(r.key, { required: !e.target.checked })} /> Optional: the document can complete without them
            </label>
          )}
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setRows((l) => [...l, row(Math.max(...l.map((x) => x.signing_order)) + 1)])}><Plus size={14} aria-hidden /> Add recipient</Button>
        <Button type="submit" variant="primary" busy={busy}>Save recipients</Button>
      </div>
    </form>
  );
}
