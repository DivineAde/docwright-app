import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Button } from "@docwright/ui";
import { BadgeCheck, Check, FilePlus2, MousePointerClick, Send } from "lucide-react";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { HeroSheet } from "@/components/hero-sheet";
import { ActivityCard, RingCard, StatusCard } from "@/components/landing/charts";
import { DevTabs } from "@/components/landing/dev-tabs";
import { LandingNav } from "@/components/landing/nav";
import { ProofChain } from "@/components/landing/proof";

const faqs: [string, string][] = [
  ["Are signatures from Docwright legally binding?", "In many countries an electronic signature is valid when the signer intends to sign and you can show who signed what and when. Docwright records that evidence for every document. Some documents, such as wills or certain property transfers, need other formalities in some places, so check the rules where you operate. This is not legal advice."],
  ["Do my signers need an account?", "No. They open the link from the email, enter a one-time code sent to the same address, and sign. It works in a phone browser."],
  ["What does the signed file include?", "The final PDF with the signatures placed on it, and a certificate listing each person, when they signed, and the hashes of the file and the audit trail."],
  ["How do I prove a document hasn't been altered?", "Upload the signed PDF to the verify page, or enter its verification code. Docwright recomputes the file's SHA-256 and compares it with the one recorded when the document was sealed."],
  ["Can I test the API without sending real documents?", "Yes. Test API keys only see test documents, so you can build your integration without touching live ones."],
  ["What happens when I reach the free limit?", "You can keep signing and managing existing documents. Sending a new one needs a plan upgrade or the next month."],
];

const steps = [
  { icon: FilePlus2, title: "Upload", body: "Drop in a PDF. It is checked and stored, and its hash is recorded straight away." },
  { icon: MousePointerClick, title: "Prepare", body: "Add people, set the signing order, and drag signature, date and text fields into place." },
  { icon: Send, title: "Send", body: "Each person gets a link and a one-time code by email. No account, works on a phone." },
  { icon: BadgeCheck, title: "Verify", body: "Download the signed PDF and certificate. Anyone can check the file against the record." },
];

const plans = [
  { name: "Free", sends: "5 sends a month", note: "For trying it on real work.", items: ["Draw, type or upload signatures", "Signed PDF and certificate", "Public verification"] },
  { name: "Pro", sends: "100 sends a month", note: "For people who sign every week.", items: ["Everything in Free", "Room for steady, weekly sending", "Priced in your local currency"], hot: true },
  { name: "Business", sends: "Unlimited sends", note: "For teams with volume.", items: ["Everything in Pro", "No monthly send limit", "Priced in your local currency"] },
];

const panel = "relative overflow-hidden rounded-[32px] bg-surface-2/70 bg-[radial-gradient(55%_45%_at_92%_100%,color-mix(in_srgb,var(--accent)_26%,transparent),transparent)]";
const h2 = "display text-[clamp(2rem,3.6vw,3rem)] font-medium leading-[1.05]";

export default function Landing() {
  return (
    <>
      <LandingNav />
      <main id="top" className="overflow-x-clip">
        {/* Hero */}
        <section className="relative px-5 pb-8 pt-14 sm:pt-20">
          <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[34rem] opacity-70 [background:repeating-linear-gradient(90deg,transparent_0_calc(8.33%-1px),var(--surface-2)_calc(8.33%-1px)_8.33%)] [mask-image:linear-gradient(to_bottom,black,transparent)]" />
          <div className="mx-auto max-w-4xl text-center">
            <h1 className="display animate-rise text-[clamp(2.8rem,6.6vw,5.4rem)] font-medium leading-[0.98]">
              Get It <span className="text-ink-soft/45">Signed.</span><br />Keep The Proof
            </h1>
            <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-ink-soft">The signing hub for your agreements. Send a PDF, collect signatures from any device, and keep an audit trail that shows if anyone touched it later.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Button asChild variant="primary" size="lg"><Link href="/register">Start for free</Link></Button>
              <Button asChild variant="quiet" size="lg"><a href="#how">See how it works</a></Button>
            </div>
            <ul className="mt-6 flex flex-wrap justify-center gap-x-8 gap-y-2 text-sm text-ink-soft">
              <li className="flex items-center gap-2"><Check className="size-4 text-leaf" /> No credit card required</li>
              <li className="flex items-center gap-2"><Check className="size-4 text-leaf" /> Signers need no account</li>
            </ul>
          </div>
          <div className="mx-auto mt-14 grid max-w-6xl items-end gap-5 lg:grid-cols-[1fr_1.7fr_1fr]">
            <div className="hidden rounded-[32px] bg-surface-2/70 p-3 lg:block"><StatusCard /></div>
            <div className="rounded-[32px] bg-night p-3 sm:p-5">
              <div className="mb-3 flex items-center gap-2 px-2 text-xs font-medium text-white/80"><span aria-hidden className="size-2 rounded-full bg-primary" /> Try it. Sign the document.</div>
              <HeroSheet />
            </div>
            <div className="hidden rounded-[32px] bg-surface-2/70 p-3 lg:block"><ActivityCard /></div>
          </div>
        </section>

        {/* Works with */}
        <section aria-label="Built on" className="px-5 py-20 text-center">
          <h2 className="display text-xl font-semibold">Built on tools you can trust</h2>
          <ul className="mx-auto mt-9 flex max-w-5xl flex-wrap items-center justify-center gap-x-12 gap-y-5 text-2xl font-semibold text-ink-soft/55 sm:text-3xl">
            {["PostgreSQL", "Backblaze B2", "Paystack", "Flutterwave", "PDF.js"].map((n) => <li key={n} className="display">{n}</li>)}
          </ul>
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-20 px-5 pb-24">
          <div className={`${panel} mx-auto grid max-w-6xl gap-10 p-8 sm:p-12 lg:grid-cols-[0.9fr_1.1fr]`}>
            <div className="flex flex-col">
              <h2 className={h2}>One Flow, From File To Signed</h2>
              <p className="mt-5 max-w-md leading-relaxed text-ink-soft">Docwright covers the whole path of an agreement. You prepare it once, your signers handle the rest, and the record is kept for you.</p>
              <p className="mt-4 max-w-md leading-relaxed text-ink-soft">Every step is written to an audit trail, so you can always show who did what and when.</p>
              <div className="mt-8 lg:mt-auto"><Button asChild variant="primary"><Link href="/register">Start for free</Link></Button></div>
            </div>
            <ol className="grid gap-4 sm:grid-cols-2">
              {steps.map((s, i) => (
                <li key={s.title} className="rounded-3xl bg-surface p-6 shadow-lift">
                  <span className="flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground"><s.icon className="size-5" /></span>
                  <h3 className="display mt-5 text-lg font-semibold"><span className="sr-only">Step {i + 1}: </span>{s.title}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-ink-soft">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Proof */}
        <section id="proof" className="scroll-mt-20 px-5 pb-24">
          <div className={`${panel} mx-auto grid max-w-6xl items-center gap-10 p-6 sm:p-10 lg:grid-cols-[1.05fr_0.95fr]`}>
            <div className="rounded-[26px] bg-night p-5 sm:p-7">
              <ProofChain />
            </div>
            <div className="lg:pl-4">
              <h2 className={h2}>Built For Teams That Need Proof, Not Just A Signature</h2>
              <p className="mt-5 leading-relaxed text-ink-soft">Each action on a document is written to an audit trail where every entry’s SHA-256 hash includes the one before it. Edit the example on the left and watch the record fail.</p>
              <ul className="mt-6 space-y-3.5 text-[15px]">
                {["Know who signed what, and when", "A signed PDF and certificate for every document", "Check any file against the record on the verify page", "Reminders and expiry so nothing stalls"].map((t) => (
                  <li key={t} className="flex items-center gap-3"><span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="size-3" strokeWidth={3} /></span>{t}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Hub */}
        <section id="features" className="scroll-mt-20 px-5 pb-24">
          <div className={`${panel} mx-auto grid max-w-6xl items-center gap-10 p-8 sm:p-12 lg:grid-cols-[0.9fr_1.1fr]`}>
            <div>
              <h2 className={h2}>All Of Your Signed Documents In One Hub</h2>
              <p className="mt-5 max-w-md leading-relaxed text-ink-soft">See what is waiting, what is signed and what is about to expire, then open any document to check its activity. Save a finished document as a template and reuse it for the next client.</p>
              <p className="mt-4 max-w-md leading-relaxed text-ink-soft">Invite your team, set roles, and keep every organization’s documents separate.</p>
            </div>
            <RingCard />
          </div>
        </section>

        {/* Developers */}
        <section id="developers" className="scroll-mt-20 px-5 pb-24">
          <div className="mx-auto grid max-w-6xl gap-10 rounded-[32px] bg-night p-8 text-white sm:p-12 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <h2 className={h2}>Sign Inside Your Own Product</h2>
              <p className="mt-5 max-w-md leading-relaxed text-white/65">Create documents over the API, embed the signing page, and receive signed webhooks. Test keys only see test documents.</p>
              <Button asChild variant="primary" className="mt-8"><Link href="/developers">Read the API guide</Link></Button>
            </div>
            <DevTabs />
          </div>
        </section>

        {/* Plans */}
        <section id="plans" className="scroll-mt-20 px-5 pb-24">
          <div className="mx-auto max-w-6xl">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className={h2}>Start Free. Pay When You Send More</h2>
              <p className="mt-4 text-lg text-ink-soft">Every plan has the same features. They differ only in how many documents you can send each month. You see the price in your own currency before you pay.</p>
            </div>
            <div className="mt-12 grid gap-5 lg:grid-cols-3">
              {plans.map((p) => (
                <article key={p.name} className={`flex flex-col rounded-[28px] p-8 ${p.hot ? "bg-night text-white" : "bg-surface-2/70"}`}>
                  <h3 className="display text-xl font-semibold">{p.name}</h3>
                  <p className="display mt-4 text-3xl font-medium">{p.sends}</p>
                  <p className={`mt-1 text-sm ${p.hot ? "text-white/65" : "text-ink-soft"}`}>{p.note}</p>
                  <ul className="mt-6 flex-1 space-y-3 text-[15px]">{p.items.map((i) => <li key={i} className="flex gap-3"><Check className={`mt-0.5 size-4 shrink-0 ${p.hot ? "text-primary" : "text-leaf"}`} />{i}</li>)}</ul>
                  <Button asChild variant={p.hot ? "primary" : "quiet"} className="mt-8"><Link href="/register">{p.name === "Free" ? "Start for free" : `Start with ${p.name}`}</Link></Button>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 px-5 pb-24">
          <div className="mx-auto max-w-3xl">
            <h2 className={`${h2} text-center`}>Questions People Ask First</h2>
            <Accordion type="single" collapsible className="mt-10 space-y-3">
              {faqs.map(([q, a]) => <AccordionItem key={q} value={q} className="rounded-3xl border-0 bg-surface-2/70 px-6"><AccordionTrigger>{q}</AccordionTrigger><AccordionContent>{a}</AccordionContent></AccordionItem>)}
            </Accordion>
          </div>
        </section>

        {/* CTA */}
        <section className="px-5 pb-6">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[32px] bg-night px-6 py-20 text-center text-white sm:py-24">
            <div aria-hidden className="absolute inset-0 bg-[radial-gradient(45%_70%_at_50%_115%,color-mix(in_srgb,var(--accent)_38%,transparent),transparent)]" />
            <h2 className="display relative mx-auto max-w-2xl text-[clamp(2.1rem,4.4vw,3.6rem)] font-medium leading-[1.04]">Sign Up Today To Get Control Of Every Agreement</h2>
            <p className="relative mx-auto mt-5 max-w-lg text-white/65">Send your first document in about five minutes. The free plan needs no card.</p>
            <div className="relative mt-8 flex flex-wrap justify-center gap-3">
              <Button asChild variant="primary" size="lg"><Link href="/register">Create a free account</Link></Button>
              <Button asChild size="lg" className="!border-white/25 !bg-transparent !text-white hover:!bg-white/10"><Link href="/verify">Verify a signed PDF</Link></Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto grid max-w-6xl gap-10 px-5 py-14 text-sm text-ink-soft sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="max-w-xs"><Brand /><p className="mt-4 leading-relaxed">Document signing with a proof you can check.</p></div>
        {[
          ["Product", [["How it works", "#how"], ["Features", "#features"], ["Plans", "#plans"], ["FAQ", "#faq"]]],
          ["Developers", [["API guide", "/developers"], ["Verify a document", "/verify"]]],
          ["Account", [["Sign in", "/login"], ["Create account", "/register"]]],
        ].map(([t, ls]) => (
          <nav key={t as string} aria-label={t as string}>
            <p className="font-medium text-ink">{t as string}</p>
            <ul className="mt-4 space-y-2.5">{(ls as string[][]).map(([l, h]) => <li key={l}><Link href={h} className="hover:text-ink">{l}</Link></li>)}</ul>
          </nav>
        ))}
        <p className="border-t border-line pt-6 text-center sm:col-span-2 lg:col-span-4">© 2026 Docwright. All rights reserved.</p>
      </footer>
    </>
  );
}
