import { Button } from "@docwright/ui";
import { Fingerprint, KeyRound, Link2Off, LockKeyhole, ScanSearch, ShieldCheck, Webhook, Gauge } from "lucide-react";
import Link from "next/link";
import { ProofChain } from "@/components/landing/proof";
import { CtaBand, PageHero, h2, panel } from "@/components/site/chrome";
import { HashFile } from "@/components/site/hash-file";
import { Spot } from "@/components/site/spot";

export const metadata = { title: "Security and proof", description: "How Docwright records, seals and verifies every signed document." };

const defences = [
  { icon: Fingerprint, title: "Hash-chained audit trail", body: "Each entry’s hash covers the previous one, so one edited line breaks everything after it." },
  { icon: LockKeyhole, title: "Private storage", body: "Files sit in a private bucket and are reached through short-lived signed links." },
  { icon: KeyRound, title: "Signer verification", body: "Signers confirm with a one-time code sent to the address on the request." },
  { icon: ShieldCheck, title: "Safer sessions", body: "Sessions use HttpOnly cookies, CSRF tokens, and a strict Content-Security-Policy with per-request nonces." },
  { icon: Webhook, title: "Signed webhooks", body: "Each delivery carries an HMAC and a timestamp, so you can reject forged or replayed events." },
  { icon: Gauge, title: "Limits and idempotency", body: "Requests are rate limited, and sending a document twice with the same key does it once." },
  { icon: Link2Off, title: "Secrets encrypted at rest", body: "Two-factor secrets and webhook secrets are encrypted before they reach the database." },
  { icon: ScanSearch, title: "Optional malware scanning", body: "Point Docwright at a ClamAV server and every upload is scanned before it is accepted." },
];

export default function Security() {
  return (
    <>
      <PageHero title={<>A Signature Is Only As Good <span className="text-ink-soft/45">As Its Record</span></>} lead="Docwright writes down everything that happens to a document, then makes that record hard to change without anyone noticing.">
        <Button asChild variant="primary" size="lg"><Link href="/verify">Verify a signed PDF</Link></Button>
      </PageHero>

      <section className="px-5 pb-24 pt-8">
        <div className={`${panel} reveal mx-auto grid grid-cols-[minmax(0,1fr)] max-w-6xl items-center gap-10 p-6 sm:p-10 lg:grid-cols-[1.05fr_0.95fr]`}>
          <div className="rounded-[26px] bg-night p-5 sm:p-7"><ProofChain /></div>
          <div className="lg:pl-4">
            <h2 className={h2}>Break It Yourself</h2>
            <p className="mt-5 leading-relaxed text-ink-soft">This is the same idea the server uses, running live in your browser with real SHA-256. Change one event and every hash after it stops matching.</p>
            <p className="mt-4 leading-relaxed text-ink-soft">On a real document the check happens for you. The document page shows whether the chain is intact.</p>
          </div>
        </div>
      </section>

      <section className="px-5 pb-24">
        <div className="reveal mx-auto grid grid-cols-[minmax(0,1fr)] max-w-6xl gap-10 rounded-[32px] bg-night p-8 text-white sm:p-12 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <h2 className={h2}>Fingerprint Any File</h2>
            <p className="mt-5 max-w-md leading-relaxed text-white/65">A SHA-256 hash is a fingerprint. Docwright records one when a document is sealed. Hash your copy here and compare it with the one in your certificate: a single changed byte gives a completely different result.</p>
            <Button asChild variant="primary" className="mt-8"><Link href="/verify">Check against the record</Link></Button>
          </div>
          <HashFile />
        </div>
      </section>

      <section className="px-5 pb-24">
        <div className="mx-auto max-w-6xl">
          <h2 className={`${h2} reveal max-w-xl`}>What Protects A Document Along The Way</h2>
          <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {defences.map((d, i) => (
              <Spot as="li" key={d.title} className={`reveal ${["", "reveal-2", "reveal-3", "reveal-2"][i % 4]} rounded-[28px] bg-surface-2/70 p-6`}>
                <span className="flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground"><d.icon className="size-5" /></span>
                <h3 className="display mt-5 text-base font-semibold">{d.title}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-ink-soft">{d.body}</p>
              </Spot>
            ))}
          </ul>
        </div>
      </section>

      <section className="px-5 pb-24">
        <div className="reveal mx-auto max-w-3xl rounded-[28px] bg-surface-2/70 p-8 sm:p-10">
          <h2 className="display text-2xl font-medium">What we don’t claim</h2>
          <ul className="mt-4 space-y-3 leading-relaxed text-ink-soft">
            <li>Docwright has not been through an independent security audit.</li>
            <li>An electronic signature is valid in many places when intent and evidence are clear, but some documents need other formalities. Check the rules where you operate. This is not legal advice.</li>
            <li>A hash proves a file is unchanged since it was sealed. It does not prove who a person is beyond the email address and one-time code they used.</li>
          </ul>
        </div>
      </section>

      <CtaBand title="Send a document and see the record for yourself" />
    </>
  );
}
