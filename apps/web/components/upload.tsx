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
    <div className="mb-6 space-y-2">
      <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}
        className={cx("flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed bg-paper px-5 py-4 text-sm focus-within:border-pen", over ? "border-pen" : "border-rule")}>
        <UploadCloud aria-hidden className="shrink-0 text-pen" />
        <span aria-live="polite">{busy || "Drop PDF files here, or choose files. Up to 25 MB and 200 pages each."}</span>
        <input type="file" accept="application/pdf,.pdf" multiple className="sr-only" onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
      </label>
      {error && <Alert>{error}</Alert>}
    </div>
  );
}
