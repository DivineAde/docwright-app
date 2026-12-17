import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Button } from "@docwright/ui";
import { ArrowRight, ArrowUpRight, Check, Code2, FileCheck2, Layers, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { HeroSheet } from "@/components/hero-sheet";
import { ActivityCard, Donut, StatusCard } from "@/components/landing/charts";
import { ProofChain } from "@/components/landing/proof";
import { Architecture } from "@/components/site/architecture";
import { CtaBand, h2, panel } from "@/components/site/chrome";
import { HeroTiles } from "@/components/site/hero-tiles";
import { Spot } from "@/components/site/spot";
import { UseCases } from "@/components/site/use-cases";

export const metadata = { title: { absolute: "Docwright | Get it signed. Keep the proof" } };

const stack = ["PostgreSQL", "Backblaze B2", "Paystack", "Flutterwave", "PDF.js", "Go", "Next.js"];

const tiles = [
  { href: "/product", icon: Layers, title: "One flow, file to signed", body: "Upload, place fields, send, and download the sealed PDF with its certificate.", visual: <div className="flex justify-center"><Donut size={132} center="160" sub="documents" /></div> },
  { href: "/security", icon: ShieldCheck, title: "A record that can’t be quietly changed", body: "Every audit entry’s hash covers the one before it. Try to break it yourself.", visual: <p className="rounded-2xl bg-night p-4 font-mono text-[11px] leading-relaxed text-[#dfe8d2]">a3f9…c21 ← 9be0…77d<br />9be0…77d ← 51c4…0aa<br /><span className="text-primary">chain intact</span></p> },
  { href: "/developers", icon: Code2, title: "Sign inside your own product", body: "REST API, embedded signing and signed webhooks. Test keys keep test data apart.", visual: <p className="rounded-2xl bg-night p-4 font-mono text-[11px] leading-relaxed text-[#dfe8d2]"><span className="text-primary">POST</span> /v1/documents/:id/send<br />Idempotency-Key: send-42<br /><span className="text-white/50">→ 200 sent</span></p> },
  { href: "/pricing", icon: FileCheck2, title: "Priced by how much you send", body: "Same features on every plan. Move the slider to see which one fits.", visual: <p className="display text-center text-4xl font-medium">5 <span className="text-sm font-normal tracking-normal text-ink-soft">sends free, every month</span></p> },
];

const phones = [
  { title: "Open the link", body: "One tap from the email. No app to install, no account to make.", screen: (
    <div className="space-y-2.5"><p className="display text-[15px] font-semibold">Consulting agreement</p><p className="text-[11px] text-ink-soft">From Northwind Studio</p>
      {[90, 100, 70, 95, 60].map((w, i) => <div key={i} className="h-1.5 rounded-full bg-surface-2" style={{ width: `${w}%` }} />)}
      <div className="mt-3 rounded-full bg-primary py-2 text-center text-[12px] font-semibold text-primary-foreground">Review and sign</div></div>) },
  { title: "Confirm it’s you", body: "A one-time code goes to the same address the request was sent to.", screen: (
    <div className="space-y-3"><p className="display text-[15px] font-semibold">Enter your code</p><p className="text-[11px] text-ink-soft">Sent to ada@northwind.test</p>
      <div className="flex gap-1.5">{["4", "8", "1", "6", "2", "9"].map((d, i) => <span key={i} className="flex h-9 flex-1 items-center justify-center rounded-lg border border-line bg-canvas font-mono text-sm">{d}</span>)}</div>
      <div className="rounded-full bg-ink py-2 text-center text-[12px] font-semibold text-canvas">Continue</div></div>) },
  { title: "Sign and done", body: "Draw, type or upload a signature. The sealed copy is on its way to everyone.", screen: (
    <div className="space-y-3"><p className="display text-[15px] font-semibold">Sign here</p>
      <div className="relative h-20 rounded-xl border border-line bg-canvas"><svg viewBox="0 0 160 60" className="absolute inset-0 size-full p-2"><path d="M8 44c14-34 24-44 32-37 9 8-11 36 1 37 13 1 17-23 29-23 8 0 2 17 12 17 6 0 11-6 17-12 5 7 10 12 21 7" fill="none" stroke="#2f2fa2" strokeWidth="2.4" strokeLinecap="round" /></svg></div>
      <div className="flex items-center justify-center gap-1.5 rounded-full bg-primary py-2 text-[12px] font-semibold text-primary-foreground"><Check className="size-3.5" strokeWidth={3} /> Signed</div></div>) },
];

const without = ["PDFs passed around by email, nobody sure which is final", "Chasing people for a signature by hand", "A screenshot as the only “proof”", "No way to tell if a file changed later"];
const withDw = ["One link per signer, with a code to confirm", "Reminders and expiry run on their own", "An audit trail where each entry locks the one before it", "Anyone can check the final PDF against the record"];

const homeFaq: [string, string][] = [
  ["Do my signers need an account?", "No. They open the link from the email, enter a one-time code sent to the same address, and sign. It works in a phone browser."],
  ["How do I prove a document hasn’t been altered?", "Upload the signed PDF to the verify page, or enter its verification code. Docwright recomputes the file’s SHA-256 and compares it with the one recorded when the document was sealed."],
  ["What happens when I reach the free limit?", "You can keep signing and managing existing documents. Sending a new one needs a plan upgrade or the next month."],
];

export default function Home() {
  return (
    <>
      <section className="relative px-5 pb-4 pt-10 sm:pt-14 [@media(min-width:1024px)_and_(max-height:820px)]:pt-8">
        <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[38rem] opacity-70 [background:repeating-linear-gradient(90deg,transparent_0_calc(8.33%-1px),var(--surface-2)_calc(8.33%-1px)_8.33%)] [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        <div className="mx-auto max-w-4xl text-center">
          <h1 className="display animate-rise text-[clamp(2.7rem,6.2vw,5rem)] font-medium leading-[1.14] [@media(min-width:1024px)_and_(max-height:820px)]:text-[3.6rem]">
            Get It Signed.<br />Keep The<mark className="rounded-[0.22em] bg-primary px-[0.18em] text-primary-foreground [box-decoration-break:clone]">Proof.</mark>
          </h1>
          <p className="animate-rise mx-auto mt-6 max-w-lg text-[15px] leading-relaxed text-ink-soft [animation-delay:90ms] sm:text-base">Take full control of your agreements. Send a PDF, collect signatures from any device, and keep an audit trail that shows if anyone touched it later.</p>
          <div className="animate-rise mt-8 flex flex-wrap justify-center gap-3 [animation-delay:160ms]">
            <Button asChild variant="primary" size="lg"><Link href="/register" className="!pr-2.5">Start for free <span className="ml-1.5 flex size-7 items-center justify-center rounded-full border border-current/40"><ArrowRight className="size-4" /></span></Link></Button>
            <Button asChild variant="quiet" size="lg"><Link href="/product">See how it works</Link></Button>
          </div>
        </div>
        <div className="animate-rise -mx-5 mt-4 [animation-delay:240ms]"><HeroTiles /></div>
      </section>

      <section className="px-5 pb-12">
        <div className="reveal mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-end gap-5 lg:grid-cols-[1fr_1.7fr_1fr]">
          <div className="parallax hidden rounded-[32px] bg-surface-2/70 p-3 lg:block"><StatusCard /></div>
          <div className="rounded-[32px] bg-night p-3 sm:p-5">
            <div className="mb-3 flex items-center gap-2 px-2 text-xs font-medium text-white/80"><span aria-hidden className="size-2 rounded-full bg-primary" /> Try it. Sign the document.</div>
            <HeroSheet />
          </div>
          <div className="parallax hidden rounded-[32px] bg-surface-2/70 p-3 lg:block"><ActivityCard /></div>
        </div>
      </section>

      <section aria-label="Built on" className="reveal py-16 text-center">
        <h2 className="display text-xl font-semibold">Built on tools you can trust</h2>
        <div className="marquee relative mx-auto mt-8 max-w-5xl overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_12%,black_88%,transparent)]">
          <ul className="marquee-track flex w-max gap-14 text-2xl font-semibold text-ink-soft/55 sm:text-3xl">
            {[...stack, ...stack].map((n, i) => <li key={i} aria-hidden={i >= stack.length} className="display whitespace-nowrap">{n}</li>)}
          </ul>
        </div>
      </section>

      <section className="px-5 pb-24">
        <div className="mx-auto max-w-6xl">
          <h2 className={`${h2} reveal mx-auto max-w-2xl text-center`}>Everything You Need, Nothing You Have To Chase</h2>
          <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {tiles.map((t, i) => (
              <Spot as="li" key={t.href} className={`reveal ${i % 2 ? "reveal-2" : ""} flex flex-col overflow-hidden rounded-[28px] bg-surface-2/70 p-6`}>
                <div className="rounded-2xl bg-surface p-4 shadow-lift [min-height:8.5rem] flex flex-col justify-center">{t.visual}</div>
                <h3 className="display mt-6 text-lg font-semibold">{t.title}</h3>
                <p className="mt-1.5 flex-1 text-[15px] leading-relaxed text-ink-soft">{t.body}</p>
                <Link href={t.href} className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-ink">Learn more <ArrowUpRight className="size-4 text-leaf" /></Link>
              </Spot>
            ))}
          </ul>
        </div>
      </section>

      <section className="px-5 pb-24">
        <div className="mx-auto max-w-6xl">
          <h2 className={`${h2} reveal mx-auto max-w-2xl text-center`}>Made For The Documents You Actually Send</h2>
          <div className="reveal mt-10"><UseCases /></div>
        </div>
      </section>

      <section className="px-5 pb-24">
        <div className="mx-auto max-w-6xl">
          <div className="reveal mx-auto max-w-2xl text-center">
            <h2 className={h2}>What Your Signer Sees</h2>
            <p className="mt-4 text-lg text-ink-soft">Three taps on a phone. Nothing to download, nothing to remember.</p>
          </div>
          <ol className="mt-12 grid gap-5 md:grid-cols-3">
            {phones.map((ph, i) => (
              <Spot as="li" key={ph.title} className={`reveal ${["", "reveal-2", "reveal-3"][i]} flex flex-col items-center rounded-[32px] bg-surface-2/70 px-6 pb-8 pt-10`}>
                <div className="w-[13rem] rounded-[2.2rem] bg-night p-2 shadow-float">
                  <div className="min-h-[15rem] rounded-[1.7rem] bg-surface p-4"><div className="mx-auto mb-4 h-1 w-10 rounded-full bg-surface-2" />{ph.screen}</div>
                </div>
                <h3 className="display mt-7 text-lg font-semibold"><span className="mr-2 inline-flex size-6 items-center justify-center rounded-full bg-primary text-[13px] text-primary-foreground">{i + 1}</span>{ph.title}</h3>
                <p className="mt-1.5 max-w-[16rem] text-center text-[15px] leading-relaxed text-ink-soft">{ph.body}</p>
              </Spot>
            ))}
          </ol>
        </div>
      </section>

      <section className="px-5 pb-24">
        <div className={`${panel} reveal mx-auto grid grid-cols-[minmax(0,1fr)] max-w-6xl items-center gap-10 p-6 sm:p-10 lg:grid-cols-[1.05fr_0.95fr]`}>
          <div className="rounded-[26px] bg-night p-5 sm:p-7"><ProofChain /></div>
          <div className="lg:pl-4">
            <h2 className={h2}>Built For Teams That Need Proof, Not Just A Signature</h2>
            <p className="mt-5 leading-relaxed text-ink-soft">Each action on a document is written to an audit trail where every entry’s SHA-256 hash includes the one before it. Change the example and watch the record fail.</p>
            <Button asChild variant="primary" className="mt-8"><Link href="/security">See how the proof works</Link></Button>
          </div>
        </div>
      </section>

      <section className="px-5 pb-24">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
          <div className="overflow-hidden rounded-[32px] bg-night"><img src="/img/desk.webp" width={1200} height={942} loading="lazy" decoding="async" alt="Three signed agreements fanned out, the top one carrying a green verified seal, with a pen resting on it" className="img-reveal h-auto w-full" /></div>
          <div className="reveal">
            <h2 className={h2}>Send It Once. It Keeps Itself Moving.</h2>
            <p className="mt-5 max-w-md leading-relaxed text-ink-soft">Set the signing order, a reminder schedule and an expiry date when you send. Docwright handles the nudging while you get on with your day.</p>
            <ul className="mt-8 space-y-4">
              {["Each signer gets their own link and code", "Reminders go out on the schedule you chose", "The signed PDF and its certificate are ready the moment the last person signs"].map((t) => (
                <li key={t} className="flex gap-3"><span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="size-3.5" strokeWidth={3} /></span>{t}</li>
              ))}
            </ul>
            <Button asChild variant="primary" className="mt-9"><Link href="/product">Explore the product</Link></Button>
          </div>
        </div>
      </section>

      <section className="px-5 pb-24">
        <div className="mx-auto max-w-6xl">
          <h2 className={`${h2} reveal mx-auto max-w-2xl text-center`}>Less Chasing. More Certainty.</h2>
          <div className="mt-12 grid gap-5 md:grid-cols-2">
            <div className="reveal rounded-[28px] bg-surface-2/70 p-8">
              <h3 className="display text-xl font-semibold text-ink-soft">Signing by email attachment</h3>
              <ul className="mt-6 space-y-4">{without.map((t) => <li key={t} className="flex gap-3 text-ink-soft"><X className="mt-0.5 size-5 shrink-0 text-danger" />{t}</li>)}</ul>
            </div>
            <div className="reveal reveal-2 rounded-[28px] bg-night p-8 text-white">
              <h3 className="display text-xl font-semibold">With Docwright</h3>
              <ul className="mt-6 space-y-4">{withDw.map((t) => <li key={t} className="flex gap-3"><Check className="mt-0.5 size-5 shrink-0 text-primary" strokeWidth={3} />{t}</li>)}</ul>
            </div>
          </div>
        </div>
      </section>

      <section className="px-5 pb-24">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[32px] bg-night">
          <img src="/img/chain.webp" width={1600} height={800} loading="lazy" decoding="async" alt="A row of agreements receding into the distance, the nearest one stamped with a green verified seal" className="img-reveal h-[22rem] w-full object-cover object-right sm:h-auto" />
          <div className="reveal absolute inset-x-4 bottom-4 flex flex-col gap-6 rounded-[26px] bg-black/55 p-6 text-white backdrop-blur-md sm:inset-x-8 sm:bottom-8 sm:flex-row sm:items-end sm:justify-between sm:p-8 lg:max-w-md">
            <div>
              <h2 className="display text-[clamp(1.6rem,3vw,2.4rem)] font-medium leading-[1.08]">Every Signature Leaves A Trail</h2>
              <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-white/70">Sent, opened, signed, sealed. Each step is recorded in order, so the story of a document is never in doubt.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="px-5 pb-24"><Architecture /></section>

      <section className="px-5 pb-24">
        <div className="mx-auto max-w-3xl">
          <h2 className={`${h2} reveal text-center`}>Questions People Ask First</h2>
          <Accordion type="single" collapsible className="mt-10 space-y-3">
            {homeFaq.map(([q, a]) => <AccordionItem key={q} value={q} className="rounded-3xl border-0 bg-surface-2/70 px-6"><AccordionTrigger>{q}</AccordionTrigger><AccordionContent>{a}</AccordionContent></AccordionItem>)}
          </Accordion>
          <p className="mt-6 text-center"><Link href="/faq" className="inline-flex items-center gap-1.5 text-sm font-medium">More answers <ArrowUpRight className="size-4 text-leaf" /></Link></p>
        </div>
      </section>

      <CtaBand />
    </>
  );
}
