"use client";
import { Button } from "@docwright/ui";
import { Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

const plans = [
  { name: "Free", max: 5, sends: "5 sends a month", note: "For trying it on real work.", items: ["Draw, type or upload signatures", "Signed PDF and certificate", "Public verification"] },
  { name: "Pro", max: 100, sends: "100 sends a month", note: "For people who sign every week.", items: ["Everything in Free", "Room for steady, weekly sending", "Priced in your local currency"] },
  { name: "Business", max: Infinity, sends: "Unlimited sends", note: "For teams with volume.", items: ["Everything in Pro", "No monthly send limit", "Priced in your local currency"] },
];

export function PlanPicker() {
  const [n, setN] = useState(12);
  const fit = plans.findIndex((p) => n <= p.max);
  return (
    <div>
      <div className="mx-auto max-w-2xl rounded-[28px] bg-surface-2/70 p-6 sm:p-8">
        <label htmlFor="sends" className="display text-lg font-semibold">How many documents do you send in a month?</label>
        <div className="mt-6 flex items-center gap-5">
          <input id="sends" type="range" min={0} max={150} step={1} value={n} onChange={(e) => setN(Number(e.target.value))}
            aria-valuetext={n > 100 ? "More than 100" : `${n} documents`} className="h-2 flex-1 cursor-pointer accent-[var(--leaf)]" />
          <output htmlFor="sends" className="display w-24 text-right text-3xl font-medium tabular-nums">{n > 100 ? "100+" : n}</output>
        </div>
        <p aria-live="polite" className="mt-4 text-ink-soft">That fits <strong className="font-semibold text-ink">{plans[fit].name}</strong>: {plans[fit].sends.toLowerCase()}.</p>
      </div>
      <div className="mt-8 grid gap-5 lg:grid-cols-3">
        {plans.map((p, i) => {
          const on = i === fit;
          return (
            <article key={p.name} data-fit={on} className={`flex flex-col rounded-[28px] p-8 transition-[transform,box-shadow,background-color] duration-500 ease-out ${on ? "-translate-y-2 bg-night text-white shadow-float" : "bg-surface-2/70"}`}>
              <div className="flex items-center justify-between"><h3 className="display text-xl font-semibold">{p.name}</h3>{on && <span className="rounded-full bg-primary px-3 py-0.5 text-xs font-medium text-primary-foreground">Fits you</span>}</div>
              <p className="display mt-4 text-3xl font-medium">{p.sends}</p>
              <p className={`mt-1 text-sm ${on ? "text-white/65" : "text-ink-soft"}`}>{p.note}</p>
              <ul className="mt-6 flex-1 space-y-3 text-[15px]">{p.items.map((t) => <li key={t} className="flex gap-3"><Check className={`mt-0.5 size-4 shrink-0 ${on ? "text-primary" : "text-leaf"}`} />{t}</li>)}</ul>
              <Button asChild variant={on ? "primary" : "quiet"} className="mt-8"><Link href="/register">{p.name === "Free" ? "Start for free" : `Start with ${p.name}`}</Link></Button>
            </article>
          );
        })}
      </div>
    </div>
  );
}
