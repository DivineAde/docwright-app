"use client";
import type { VerificationResult } from "@docwright/api-client";
import { Alert, Button, TextField } from "@docwright/ui";
import { useEffect, useState, type FormEvent } from "react";
import { Brand } from "@/components/brand";
import { api, formatDate, message, sha256Hex } from "@/lib/api";

export default function Verify() {
  const [id, setId] = useState("");
  const [file, setFile] = useState<File>();
  const [result, setResult] = useState<VerificationResult>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setId(new URLSearchParams(location.search).get("id") ?? ""), []);

  async function check(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setResult(undefined);
    try {
      // The file is hashed here in the browser and never uploaded.
      const sha256 = file ? await sha256Hex(await file.arrayBuffer()) : "";
      setResult(await api<VerificationResult>("POST", "/verification/check", { body: { verification_id: id.trim(), sha256 } }));
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  const matched = result?.file_match === "signed" || result?.file_match === "certificate";
  const good = result?.found && result.audit_chain_intact && result.status === "completed" && (!result.file_match || matched);
  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <Brand />
      <h1 className="mt-8 display text-4xl font-semibold">Check a signed document</h1>
      <p className="mt-2 text-ink-soft">Choose the PDF, enter its verification ID, or both. Your file stays on your device.</p>
      <form onSubmit={check} className="mt-6 space-y-4 rounded-3xl border border-line bg-surface p-6 shadow-lift">
        <label className="block text-sm font-medium">Signed PDF or certificate
          <input type="file" accept="application/pdf" className="mt-1 block text-sm" onChange={(e) => setFile(e.target.files?.[0])} />
        </label>
        <TextField label="Verification ID" placeholder="dwv_…" value={id} onChange={(e) => setId(e.target.value)} />
        <Button type="submit" variant="primary" busy={busy} disabled={!file && !id.trim()}>Check document</Button>
      </form>
      <div aria-live="polite" className="mt-5">
        {error && <Alert>{error}</Alert>}
        {result && !result.found && <Alert>No record matches. The ID may be wrong, or the file was changed after signing.</Alert>}
        {result?.found && (
          <section className={`rounded-3xl border-2 p-6 ${good ? "border-seal bg-seal-soft" : "border-danger bg-danger-soft"}`}>
            <h2 className={`text-lg font-semibold ${good ? "text-seal" : "text-danger"}`}>
              {result.file_match === "none" ? "This file does not match the signed record"
                : result.file_match === "original" ? "This is the unsigned original"
                : !result.audit_chain_intact ? "The audit record does not verify"
                : result.status !== "completed" ? `Signing is not complete (${result.status?.replace(/_/g, " ")})`
                : matched ? "This file is unchanged since completion" : "This document was completed"}
            </h2>
            {result.test_mode && <p className="mt-1 text-sm text-danger">Test document with no legal effect.</p>}
            <dl className="mt-3 space-y-2 text-sm">
              <div><dt className="text-ink-soft">Sent by</dt><dd>{result.sent_by}</dd></div>
              {result.completed_at && <div><dt className="text-ink-soft">Completed</dt><dd>{formatDate(result.completed_at, true)}</dd></div>}
              {result.completed_sha256 && <div><dt className="text-ink-soft">SHA-256 of the signed PDF</dt><dd className="break-all font-mono text-xs">{result.completed_sha256}</dd></div>}
              <div><dt className="text-ink-soft">Signers</dt>{result.signers?.map((s, i) => <dd key={i}>{s.name} ({s.role}) {s.completed_at ? formatDate(s.completed_at, true) : "has not signed"}</dd>)}</div>
            </dl>
            <p className="mt-3 text-xs text-ink-soft">This confirms integrity against Docwright’s records. It is not a legal opinion or a certificate-based digital signature.</p>
          </section>
        )}
      </div>
    </main>
  );
}
