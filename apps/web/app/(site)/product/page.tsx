import { Button } from "@docwright/ui";
import { BadgeCheck, BellRing, CalendarClock, Code2, FileSignature, ListOrdered, Users } from "lucide-react";
import Link from "next/link";
import { RingCard } from "@/components/landing/charts";
import { CtaBand, PageHero, h2, panel } from "@/components/site/chrome";
import { Spot } from "@/components/site/spot";

export const metadata = { title: "Product", description: "Upload, prepare, send and verify signed PDFs, with every step recorded." };

const Chip = ({ children, className }: { children: string; className: string }) => (
  <span className={`absolute rounded-md border-2 border-dashed border-leaf bg-primary/25 px-2 py-1 text-[10px] font-semibold ${className}`}>{children}</span>
);

const steps = [
  { n: "Upload", body: "Drop in a PDF. It is checked, stored privately, and its SHA-256 hash is recorded straight away.",
    art: (
      <div className="rounded-2xl border-2 border-dashed border-line bg-canvas p-5">
        <p className="text-sm font-medium">NDA-northwind.pdf</p>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full w-4/5 rounded-full bg-primary" /></div>
        <p className="mt-3 font-mono text-[11px] text-ink-soft">sha256 a3f9…c21 recorded</p>
      </div>) },
  { n: "Prepare", body: "Add people, set the signing order, then drag signature, date and text fields onto the page.",
    art: (
      <div className="relative h-44 rounded-2xl bg-canvas p-5">
        {[70, 90, 55, 80, 40].map((w, i) => <div key={i} className="mb-2.5 h-2 rounded-full bg-surface-2" style={{ width: `${w}%` }} />)}
        <Chip className="bottom-5 left-5">Signature</Chip><Chip className="bottom-5 right-5">Date</Chip>
      </div>) },
  { n: "Send", body: "Each person gets a link by email, then confirms with a one-time code. No account, and it works on a phone.",
    art: (
      <div className="rounded-2xl bg-canvas p-5">
        <p className="text-sm font-medium">Ada, please sign “NDA”</p>
        <div className="mt-4 flex gap-2">{["4", "8", "1", "•", "•", "•"].map((d, i) => <span key={i} className="flex h-10 w-8 items-center justify-center rounded-lg border border-line bg-surface font-mono text-sm">{d}</span>)}</div>
        <p className="mt-3 text-[11px] text-ink-soft">One-time code sent to ada@northwind.test</p>
      </div>) },
  { n: "Verify", body: "Download the sealed PDF and its certificate. Anyone can check the file against the record.",
    art: (
      <div className="rounded-2xl bg-night p-5 text-white">
        <p className="flex items-center gap-2 text-sm font-medium"><BadgeCheck className="size-5 text-primary" /> Certificate of completion</p>
        <p className="mt-3 font-mono text-[11px] text-white/60">audit chain: intact<br />file hash: matches record</p>
      </div>) },
];

const features = [
  { icon: ListOrdered, title: "Signing order", body: "Give people the same step to sign at the same time, or a higher step to wait for the earlier ones.", span: "md:col-span-3" },
  { icon: FileSignature, title: "Draw, type or upload", body: "Signers choose how their signature looks. Typed signatures use a handwriting font.", span: "md:col-span-3" },
  { icon: CalendarClock, title: "Templates", body: "Save a finished document as a template and reuse its fields for the next client.", span: "md:col-span-2" },
  { icon: BellRing, title: "Reminders and expiry", body: "Set how many days between reminders and when a request expires. Stalled agreements surface by themselves.", span: "md:col-span-2" },
  { icon: Users, title: "Teams and roles", body: "Invite colleagues, set roles, and keep each organization’s documents separate.", span: "md:col-span-2" },
];

export default function Product() {
  return (
    <>
      <PageHero title={<>From PDF <span className="text-ink-soft/45">To Proof</span></>} lead="Docwright covers the whole path of an agreement. You prepare it once, your signers handle the rest, and the record is kept for you.">
        <Button asChild variant="primary" size="lg"><Link href="/register">Start for free</Link></Button>
        <Button asChild variant="quiet" size="lg"><Link href="/security">How the proof works</Link></Button>
      </PageHero>

      <section className="px-5 pb-24 pt-8">
        <div className="mx-auto grid grid-cols-[minmax(0,1fr)] max-w-6xl gap-10 lg:grid-cols-[0.8fr_1.2fr]">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <h2 className={h2}>Four Steps, Each One Written Down</h2>
            <p className="mt-5 max-w-md leading-relaxed text-ink-soft">Every step lands in an audit trail, so you can always show who did what and when.</p>
          </div>
          <ol className="space-y-5">
            {steps.map((s, i) => (
              <Spot as="li" key={s.n} className="reveal rounded-[28px] bg-surface-2/70 p-6 sm:p-8">
                <div className="flex items-center gap-3"><span className="flex size-9 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground">{i + 1}</span><h3 className="display text-xl font-semibold">{s.n}</h3></div>
                <p className="mt-3 max-w-md leading-relaxed text-ink-soft">{s.body}</p>
                <div className="mt-6 shadow-lift [&>*]:shadow-none">{s.art}</div>
              </Spot>
            ))}
          </ol>
        </div>
      </section>

      <section className="px-5 pb-24">
        <div className="mx-auto max-w-6xl">
          <h2 className={`${h2} reveal max-w-xl`}>The Small Things That Keep Agreements Moving</h2>
          <ul className="mt-10 grid gap-5 md:grid-cols-6">
            {features.map((f) => (
              <Spot as="li" key={f.title} className={`reveal ${f.span} rounded-[28px] bg-surface-2/70 p-7`}>
                <span className="flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground"><f.icon className="size-5" /></span>
                <h3 className="display mt-5 text-lg font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-ink-soft">{f.body}</p>
              </Spot>
            ))}
          </ul>
        </div>
      </section>

      <section className="px-5 pb-24">
        <div className={`${panel} reveal mx-auto grid grid-cols-[minmax(0,1fr)] max-w-6xl items-center gap-10 p-8 sm:p-12 lg:grid-cols-[0.9fr_1.1fr]`}>
          <div>
            <h2 className={h2}>All Of Your Signed Documents In One Hub</h2>
            <p className="mt-5 max-w-md leading-relaxed text-ink-soft">See what is waiting, what is signed and what is about to expire, then open any document to check its activity.</p>
            <p className="mt-4 max-w-md leading-relaxed text-ink-soft">Search, filter by status, and download the signed file and certificate whenever you need them.</p>
          </div>
          <RingCard />
        </div>
      </section>

      <section className="px-5 pb-24">
        <Spot className="reveal mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 rounded-[28px] bg-night p-8 text-white sm:flex-row sm:items-center sm:p-10">
          <div className="flex items-start gap-4"><Code2 className="mt-1 size-6 shrink-0 text-primary" /><div><h2 className="display text-2xl font-medium">Need it inside your own product?</h2><p className="mt-1.5 max-w-lg text-white/65">Create documents over the API, embed the signing page, and receive signed webhooks.</p></div></div>
          <Button asChild variant="primary"><Link href="/developers">Read the API guide</Link></Button>
        </Spot>
      </section>

      <CtaBand />
    </>
  );
}
