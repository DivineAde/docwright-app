import { Button } from "@docwright/ui";
import Link from "next/link";
import { CtaBand, PageHero, h2, panel } from "@/components/site/chrome";
import { Spot } from "@/components/site/spot";
import { site } from "@/lib/site";

export const metadata = { title: "About", description: "Why Docwright exists, how it is built, and what it will and won’t claim." };

const principles = [
  { title: "Records, not claims", body: "Anything Docwright says about a document comes from a record you can inspect: an audit entry, a hash, a certificate." },
  { title: "Real integrations only", body: "Payments, storage and email use the real services. When one isn’t configured, the app says so instead of pretending it worked." },
  { title: "Honest about the edges", body: "Docwright says what it hasn’t done. There is no independent audit yet, and it is not legal advice." },
];

const Node = ({ x, y, w = 132, label, sub, dark }: { x: number; y: number; w?: number; label: string; sub: string; dark?: boolean }) => (
  <g>
    <rect x={x} y={y} width={w} height="56" rx="16" className={dark ? "fill-[#0d100b]" : "fill-surface stroke-line"} />
    <text x={x + w / 2} y={y + 24} textAnchor="middle" className={`text-[13px] font-semibold ${dark ? "fill-white" : "fill-ink"}`}>{label}</text>
    <text x={x + w / 2} y={y + 42} textAnchor="middle" className={`text-[10px] ${dark ? "fill-white/60" : "fill-ink-soft"}`}>{sub}</text>
  </g>
);

export default function About() {
  return (
    <>
      <PageHero title={<>Built To Be <span className="text-ink-soft/45">Checked</span></>} lead="Docwright started from a simple frustration: signed documents are easy to make and hard to trust later. The product is built around making the trust part visible." />

      <section className="px-5 pb-24 pt-6">
        <ul className="mx-auto grid max-w-6xl gap-5 md:grid-cols-3">
          {principles.map((p, i) => (
            <Spot as="li" key={p.title} className={`reveal ${["", "reveal-2", "reveal-3"][i]} rounded-[28px] bg-surface-2/70 p-8`}>
              <h2 className="display text-xl font-semibold">{p.title}</h2>
              <p className="mt-2 leading-relaxed text-ink-soft">{p.body}</p>
            </Spot>
          ))}
        </ul>
      </section>

      <section className="px-5 pb-24">
        <div className={`${panel} reveal mx-auto max-w-6xl p-8 sm:p-12`}>
          <h2 className={h2}>How It Fits Together</h2>
          <p className="mt-4 max-w-xl leading-relaxed text-ink-soft">A Go API on PostgreSQL, a Next.js app, and a job queue for the slow work like sending email and sealing PDFs. Files live in private object storage.</p>
          <svg viewBox="0 0 760 300" role="img" aria-label="Diagram: browser to Next.js web app to Go API, which uses PostgreSQL, Redis and Backblaze B2; a worker reads jobs from PostgreSQL and sends email" className="mt-10 h-auto w-full">
            <g className="stroke-ink-soft/45" strokeWidth="1.5" fill="none" strokeDasharray="4 5">
              <path d="M132 58h50" /><path d="M314 58h50" />
              <path d="M496 58c40 0 40-30 80-30h4" /><path d="M496 58h84" /><path d="M496 58c40 0 40 30 80 30h4" />
              <path d="M430 86v78" /><path d="M430 220v20" /><path d="M496 190h84" />
            </g>
            <Node x={0} y={30} w={132} label="Browser" sub="signers and owners" />
            <Node x={182} y={30} w={132} label="Next.js app" sub="pages and /v1 proxy" />
            <Node x={364} y={30} w={132} label="Go API" sub="rules and records" dark />
            <Node x={580} y={0} w={170} label="PostgreSQL" sub="documents, audit chain" />
            <Node x={580} y={60} w={170} label="Redis" sub="rate limits" />
            <Node x={364} y={164} w={132} label="Worker" sub="email, sealing, sweeps" dark />
            <Node x={580} y={162} w={170} label="Backblaze B2" sub="private PDF storage" />
            <Node x={364} y={240} w={132} label="Email" sub="SMTP provider" />
          </svg>
        </div>
      </section>

      {site.builder.name && (
        <section className="px-5 pb-24">
          <div className="reveal mx-auto max-w-3xl rounded-[28px] bg-night p-10 text-center text-white">
            <h2 className="display text-2xl font-medium">Designed and built by {site.builder.name}</h2>
            {site.builder.url && <Button asChild variant="primary" className="mt-6"><a href={site.builder.url}>See more of the work</a></Button>}
          </div>
        </section>
      )}

      <section className="px-5 pb-24">
        <div className="reveal mx-auto flex max-w-3xl flex-col items-center gap-4 text-center">
          <h2 className={h2}>Read The Details</h2>
          <p className="max-w-lg text-ink-soft">The security page lists what is built in and what we don’t claim, and the API guide covers everything a developer needs.</p>
          <div className="mt-2 flex flex-wrap justify-center gap-3">
            <Button asChild variant="quiet"><Link href="/security">Security and proof</Link></Button>
            <Button asChild variant="quiet"><Link href="/developers">API guide</Link></Button>
          </div>
        </div>
      </section>
      <CtaBand />
    </>
  );
}
