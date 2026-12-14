"use client";
// Real SHA-256 hash chain, recomputed in the browser. Same idea as the server's audit trail:
// each event's hash covers the previous hash, so changing one entry breaks every entry after it.
import { sha256Hex } from "@/lib/api";
import { Button } from "@docwright/ui";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";

const EVENTS = [
  "Document sent to ada@northwind.test",
  "Ada opened the document",
  "Ada verified with a one-time code",
  "Ada signed 2 fields",
  "Document sealed, PDF hash recorded",
];
const TAMPERED = "Ada declined to sign";

async function chain(events: string[]) {
  const out: string[] = [];
  let prev = "0".repeat(64);
  for (const e of events) {
    prev = await sha256Hex(new TextEncoder().encode(prev + e).buffer as ArrayBuffer);
    out.push(prev);
  }
  return out;
}

export function ProofChain() {
  const [orig, setOrig] = useState<string[]>([]);
  const [now, setNow] = useState<string[]>([]);
  const [edited, setEdited] = useState(false);
  const events = edited ? EVENTS.map((e, i) => (i === 2 ? TAMPERED : e)) : EVENTS;
  useEffect(() => { chain(EVENTS).then(setOrig); }, []);
  useEffect(() => { chain(events).then(setNow); }, [edited]); // eslint-disable-line react-hooks/exhaustive-deps
  const firstBad = now.findIndex((h, i) => orig[i] && h !== orig[i]);
  return (
    <div>
      <ol className="space-y-2.5">
        {events.map((e, i) => {
          const bad = firstBad !== -1 && i >= firstBad;
          return (
            <li key={i} className={`flex items-center gap-4 rounded-2xl border px-4 py-3.5 transition-colors duration-500 ${bad ? "border-[#ff8a80]/50 bg-[#ff8a80]/10" : "border-white/10 bg-white/[0.04]"}`}>
              <span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${bad ? "bg-[#ff8a80]/20 text-[#ff8a80]" : "bg-[#4fd1a1]/15 text-[#4fd1a1]"}`}>
                {bad ? <ShieldAlert className="size-4" /> : <ShieldCheck className="size-4" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-[15px] ${i === 2 && edited ? "font-semibold text-white" : "text-white/90"}`}>{e}</span>
                <span className={`mt-0.5 block truncate font-mono text-[11px] ${bad ? "text-[#ff8a80]" : "text-white/45"}`}>{now[i] ? now[i].slice(0, 40) + "…" : "computing"}</span>
              </span>
              <span className={`hidden text-xs font-medium sm:block ${bad ? "text-[#ff8a80]" : "text-[#4fd1a1]"}`}>{bad ? "Hash no longer matches" : "Matches"}</span>
            </li>
          );
        })}
      </ol>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <Button variant="light" onClick={() => setEdited((v) => !v)}>{edited ? "Restore the record" : "Change event 3"}</Button>
        <p aria-live="polite" className="text-sm text-white/60">
          {edited ? `Event 3 now reads “${TAMPERED}”. It and every hash after it changed, so verification fails.` : "Every hash covers the one before it."}
        </p>
      </div>
    </div>
  );
}
