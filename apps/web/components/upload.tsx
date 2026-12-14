"use client";
import type { Doc } from "@docwright/api-client";
import { Alert, cx } from "@docwright/ui";
import { UploadCloud } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, message } from "@/lib/api";

// create -> signed URL -> PUT straight to storage -> confirm.
async function uploadOne(file: File) {
  if (file.size > 25 * 1024 * 1024) throw new Error(`${file.name} is larger than 25 MB.`);
  const doc = await api<Doc>("POST", "/documents", { body: { title: file.name.replace(/\.pdf$/i, "").slice(0, 200) || "Untitled" } });
  const target = await api<{ url: string; headers: Record<string, string> }>("POST", `/documents/${doc.id}/upload-url`);
  const put = await fetch(target.url, { method: "PUT", headers: target.headers, body: file });
  if (!put.ok) throw new Error(`${file.name} did not upload. Try again.`);
  await api("POST", `/documents/${doc.id}/confirm-upload`);
  return doc.id;
}

export function Upload({ onUploaded }: { onUploaded?: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  async function take(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (!files.length || busy) return;
    setError("");
    try {
      let last = "";
      for (const [i, f] of files.entries()) {
        setBusy(`Uploading ${i + 1} of ${files.length}: ${f.name}`);
        last = await uploadOne(f);
      }
      onUploaded?.();
      if (files.length === 1) router.push(`/app/documents/${last}`);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="mb-8 space-y-2">
      <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}
        className={cx("group flex cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-dashed px-6 py-9 text-center transition-colors focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/15", over ? "border-primary bg-primary/5" : "border-line bg-surface hover:border-primary/60")}>
        <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-leaf transition-transform group-hover:-translate-y-0.5"><UploadCloud aria-hidden className="size-6" /></span>
        <span aria-live="polite" className="font-medium">{busy || "Drop PDFs here, or choose files"}</span>
        {!busy && <span className="text-sm text-ink-soft">Up to 25 MB and 200 pages each</span>}
        <input type="file" accept="application/pdf,.pdf" multiple className="sr-only" onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
      </label>
      {error && <Alert>{error}</Alert>}
    </div>
  );
}
