import { Button } from "@docwright/ui";
import Link from "next/link";
import { Architecture } from "@/components/site/architecture";
import { CtaBand, PageHero, h2 } from "@/components/site/chrome";
import { Spot } from "@/components/site/spot";
import { site } from "@/lib/site";

export const metadata = { title: "About", description: "Why Docwright exists, how it is built, and what it will and won’t claim." };

const principles = [
  { title: "Records, not claims", body: "Anything Docwright says about a document comes from a record you can inspect: an audit entry, a hash, a certificate." },
  { title: "Real integrations only", body: "Payments, storage and email use the real services. When one isn’t configured, the app says so instead of pretending it worked." },
  { title: "Honest about the edges", body: "Docwright says what it hasn’t done. There is no independent audit yet, and it is not legal advice." },
];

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

      <section className="px-5 pb-24"><Architecture /></section>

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
