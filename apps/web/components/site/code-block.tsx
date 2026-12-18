"use client";
import { Check, Copy } from "lucide-react";
import { useState } from "react";

/** A code sample with a copy button. `title` is a short caption such as a file name or language. */
export function CodeBlock({ code, title }: { code: string; title?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked: the text is still selectable */
    }
  }
  return (
    <div className="mt-4 overflow-hidden rounded-3xl border border-line bg-surface shadow-lift">
      <div className="flex items-center justify-between border-b border-line px-5 py-2.5 text-xs text-ink-soft">
        <span>{title ?? ""}</span>
        <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium hover:bg-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--leaf)]">
          {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre tabIndex={0} className="overflow-x-auto p-5 font-mono text-xs leading-relaxed sm:p-6">{code}</pre>
    </div>
  );
}
