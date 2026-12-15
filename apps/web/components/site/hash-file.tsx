"use client";
// Hashes a file you choose, in this tab. Nothing is uploaded.
import { sha256Hex } from "@/lib/api";
import { Button } from "@docwright/ui";
import { Check, Copy, FileUp } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";

const MAX = 150 * 1024 * 1024;

export function HashFile() {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [state, setState] = useState<{ name: string; size: number; hash?: string; error?: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function run(file?: File) {
    if (!file) return;
    if (file.size > MAX) { setState({ name: file.name, size: file.size, error: "That file is over 150 MB. Try a smaller one." }); return; }
    setState({ name: file.name, size: file.size });
    try { setState({ name: file.name, size: file.size, hash: await sha256Hex(await file.arrayBuffer()) }); }
    catch { setState({ name: file.name, size: file.size, error: "This browser could not read that file." }); }
  }
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); run(e.dataTransfer.files[0]); };

  return (
    <div>
      <button type="button" onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}
        className={`flex w-full flex-col items-center gap-2 rounded-3xl border-2 border-dashed px-6 py-10 text-center transition-colors ${over ? "border-primary bg-primary/10" : "border-white/20 hover:border-white/40"}`}>
        <FileUp className="size-7 text-primary" aria-hidden />
        <span className="font-medium">Drop any file here, or choose one</span>
        <span className="text-sm text-white/60">It is hashed in your browser and never uploaded.</span>
      </button>
      <input ref={input} type="file" className="sr-only" aria-label="Choose a file to hash" onChange={(e) => run(e.target.files?.[0])} />
      <div aria-live="polite" className="mt-4 min-h-[5.5rem]">
        {state && (
          <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
            <p className="truncate text-sm text-white/80">{state.name} <span className="text-white/45">· {(state.size / 1024).toFixed(state.size > 1048576 ? 0 : 1)} KB</span></p>
            {state.error ? <p className="mt-2 text-sm text-[#ff8a80]">{state.error}</p>
              : state.hash ? (
                <div className="mt-2 flex items-start gap-3">
                  <code className="min-w-0 flex-1 break-all font-mono text-[12px] leading-relaxed text-[#dfe8d2]">{state.hash}</code>
                  <Button size="sm" variant="light" onClick={async () => { try { await navigator.clipboard.writeText(state.hash!); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch {} }}>{copied ? <><Check /> Copied</> : <><Copy /> Copy</>}</Button>
                </div>
              ) : <p className="mt-2 text-sm text-white/60">Computing SHA-256…</p>}
          </div>
        )}
      </div>
    </div>
  );
}
