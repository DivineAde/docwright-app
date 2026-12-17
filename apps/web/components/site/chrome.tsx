import { Button } from "@docwright/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "@/components/brand";
import { site } from "@/lib/site";

export const panel = "relative overflow-hidden rounded-[32px] bg-surface-2/70 bg-[radial-gradient(55%_45%_at_92%_100%,color-mix(in_srgb,var(--accent)_26%,transparent),transparent)]";
export const h2 = "display text-[clamp(2rem,3.6vw,3rem)] font-medium leading-[1.05]";

export function PageHero({ eyebrow, title, lead, children }: { eyebrow?: string; title: ReactNode; lead: string; children?: ReactNode }) {
  return (
    <section className="relative px-5 pb-10 pt-16 sm:pt-24">
      <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[30rem] opacity-70 [background:repeating-linear-gradient(90deg,transparent_0_calc(8.33%-1px),var(--surface-2)_calc(8.33%-1px)_8.33%)] [mask-image:linear-gradient(to_bottom,black,transparent)]" />
      <div className="mx-auto max-w-3xl text-center">
        {eyebrow && <p className="animate-rise mx-auto mb-5 inline-flex rounded-full bg-primary px-3.5 py-1 text-sm font-medium text-primary-foreground">{eyebrow}</p>}
        <h1 className="display animate-rise text-[clamp(2.5rem,5.6vw,4.6rem)] font-medium leading-[1]">{title}</h1>
        <p className="animate-rise mx-auto mt-6 max-w-xl text-lg leading-relaxed text-ink-soft [animation-delay:90ms]">{lead}</p>
        {children && <div className="animate-rise mt-8 flex flex-wrap justify-center gap-3 [animation-delay:160ms]">{children}</div>}
      </div>
    </section>
  );
}

export function CtaBand({ title = "Sign Up Today To Get Control Of Every Agreement", lead = "Send your first document in about five minutes. The free plan needs no card." }: { title?: string; lead?: string }) {
  return (
    <section className="px-5 pb-6">
      <div className="reveal relative mx-auto max-w-6xl overflow-hidden rounded-[32px] bg-night px-6 py-20 text-center text-white sm:py-24">
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(45%_70%_at_50%_115%,color-mix(in_srgb,var(--accent)_38%,transparent),transparent)]" />
        <h2 className="display relative mx-auto max-w-2xl text-[clamp(2.1rem,4.4vw,3.6rem)] font-medium leading-[1.04]">{title}</h2>
        <p className="relative mx-auto mt-5 max-w-lg text-white/65">{lead}</p>
        <div className="relative mt-8 flex flex-wrap justify-center gap-3">
          <Button asChild variant="primary" size="lg"><Link href="/register">Create a free account</Link></Button>
          <Button asChild size="lg" className="!border-white/25 !bg-transparent !text-white hover:!bg-white/10"><Link href="/verify">Verify a signed PDF</Link></Button>
        </div>
      </div>
    </section>
  );
}

const cols: [string, [string, string][]][] = [
  ["Product", [["How it works", "/product"], ["Security and proof", "/security"], ["Pricing", "/pricing"], ["FAQ", "/faq"]]],
  ["Developers", [["API guide", "/developers"], ["Verify a document", "/verify"], ["About", "/about"]]],
  ["Account", [["Sign in", "/login"], ["Create account", "/register"]]],
];

export function SiteFooter() {
  return (
    <footer className="overflow-x-clip">
    <div className="mx-auto grid max-w-6xl gap-10 px-5 pb-10 pt-14 text-sm text-ink-soft sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
      <div className="max-w-xs"><Brand /><p className="mt-4 leading-relaxed">Document signing with a proof you can check.</p></div>
      {cols.map(([t, ls]) => (
        <nav key={t} aria-label={t}>
          <p className="font-medium text-ink">{t}</p>
          <ul className="mt-4 space-y-2.5">{ls.map(([l, h]) => <li key={l}><Link href={h} className="transition-colors hover:text-ink">{l}</Link></li>)}</ul>
        </nav>
      ))}
      <p className="border-t border-line pt-6 text-center sm:col-span-2 lg:col-span-4">
        © 2026 {site.name}. All rights reserved.
        {site.builder.name && <> Designed and built by {site.builder.url ? <a className="text-ink underline underline-offset-4" href={site.builder.url}>{site.builder.name}</a> : site.builder.name}.</>}
      </p>
    </div>
    <p aria-hidden className="wordmark reveal display pointer-events-none mx-auto mt-2 select-none whitespace-nowrap text-center font-semibold leading-[0.82] tracking-[-0.055em]">Docwright</p>
    </footer>
  );
}
