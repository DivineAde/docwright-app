"use client";
import { Button, Tabs, TabsContent, TabsList, TabsTrigger } from "@docwright/ui";
import { Check, Copy } from "lucide-react";
import { useState } from "react";

const SAMPLES = {
  curl: `curl -X POST $API/v1/documents/$ID/send \\
  -H "Authorization: Bearer $DOCWRIGHT_KEY" \\
  -H "Idempotency-Key: send-$ID"`,
  embed: `import { Docwright } from "@docwright/signing-sdk";

Docwright.create({
  sessionToken,            // created by your server
  container: "#signing",
  baseUrl: "https://app.docwright.com",
  onComplete: ({ status }) => console.log(status),
}).mount();`,
  webhook: `const expected = crypto
  .createHmac("sha256", secret)
  .update(t + "." + rawBody)
  .digest("hex");

const fresh = Math.abs(Date.now() / 1000 - Number(t)) < 300;
const ok = fresh && crypto.timingSafeEqual(
  Buffer.from(v1), Buffer.from(expected));`,
};
const LABEL = { curl: "REST API", embed: "Embedded signing", webhook: "Webhooks" } as const;

export function DevTabs() {
  const [copied, setCopied] = useState("");
  async function copy(k: string) {
    try { await navigator.clipboard.writeText(SAMPLES[k as keyof typeof SAMPLES]); setCopied(k); setTimeout(() => setCopied(""), 1800); } catch {}
  }
  return (
    <Tabs defaultValue="curl">
      <TabsList className="!bg-white/10">
        {(Object.keys(SAMPLES) as (keyof typeof SAMPLES)[]).map((k) => <TabsTrigger key={k} value={k} className="!text-white/70 hover:!text-white data-[state=active]:!bg-white data-[state=active]:!text-[#0d100b]">{LABEL[k]}</TabsTrigger>)}
      </TabsList>
      {(Object.keys(SAMPLES) as (keyof typeof SAMPLES)[]).map((k) => (
        <TabsContent key={k} value={k} className="relative mt-4 outline-none">
          <pre tabIndex={0} className="overflow-x-auto rounded-2xl border border-white/10 bg-black/30 p-5 font-mono text-[13px] leading-relaxed text-[#dfe8d2]">{SAMPLES[k]}</pre>
          <Button size="sm" variant="light" className="absolute right-3 top-3" onClick={() => copy(k)}>{copied === k ? <><Check /> Copied</> : <><Copy /> Copy</>}</Button>
        </TabsContent>
      ))}
    </Tabs>
  );
}
