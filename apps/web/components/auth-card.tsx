import { BadgeCheck, Fingerprint, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { SignedInRedirect } from "@/lib/session";
import { Brand } from "./brand";

const points = [
  { icon: Fingerprint, title: "Every signature is fingerprinted", body: "The finished PDF and its audit trail each get a SHA-256 hash anyone can check." },
  { icon: ShieldCheck, title: "Signers need nothing", body: "A link and a one-time code. No account, no app, works on a phone." },
  { icon: BadgeCheck, title: "Proof outlives us", body: "Download the signed PDF and certificate. Verify them any time on /verify." },
];

export function AuthCard({ title, subtitle, children, footer, redirectIfSignedIn }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode; redirectIfSignedIn?: boolean }) {
  return (
    <main className="grid min-h-dvh lg:h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:overflow-hidden">
      {redirectIfSignedIn && <SignedInRedirect />}
      <section className="flex flex-col px-5 py-8 sm:px-10 lg:h-dvh lg:overflow-y-auto">
        <Brand />
        <div className="mx-auto my-auto w-full max-w-sm py-10">
          {title && <h1 className="display text-[2rem] font-semibold leading-tight">{title}</h1>}
          {subtitle && <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{subtitle}</p>}
          <div className="mt-7">{children}</div>
          {footer && <div className="mt-6 text-sm text-ink-soft">{footer}</div>}
        </div>
      </section>
      <aside aria-hidden className="relative hidden overflow-hidden bg-night text-white lg:flex lg:h-dvh lg:flex-col lg:justify-center lg:px-16">
        <div className="grain absolute inset-0 opacity-40" />
        <svg viewBox="0 0 400 120" className="absolute -right-10 top-14 w-[28rem] opacity-90">
          <path d="M8 88c34-70 56-84 70-72 17 14-26 72 2 74 25 2 38-44 63-44 18 0 5 34 26 34 12 0 20-10 30-20" fill="none" stroke="#b8f23a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" pathLength="1" strokeDasharray="1" className="animate-draw" style={{ strokeDashoffset: 1 }} />
        </svg>
        <div className="relative max-w-md space-y-9 pt-24">
          <p className="display text-4xl font-semibold leading-[1.1]">Get it signed.<br />Keep the proof.</p>
          <ul className="space-y-6">
            {points.map((p) => (
              <li key={p.title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#b8f23a]"><p.icon className="size-5" /></span>
                <span><span className="block font-medium">{p.title}</span><span className="mt-0.5 block text-sm leading-relaxed text-white/60">{p.body}</span></span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </main>
  );
}
