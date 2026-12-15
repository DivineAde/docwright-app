"use client";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@docwright/ui";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";

export type Faq = { group: string; q: string; a: string };

export function FaqList({ items }: { items: Faq[] }) {
  const [term, setTerm] = useState("");
  const shown = useMemo(() => {
    const t = term.trim().toLowerCase();
    return t ? items.filter((f) => (f.q + " " + f.a).toLowerCase().includes(t)) : items;
  }, [items, term]);
  const groups = [...new Set(shown.map((f) => f.group))];
  return (
    <div>
      <label className="relative block">
        <span className="sr-only">Search questions</span>
        <Search aria-hidden className="pointer-events-none absolute left-5 top-1/2 size-5 -translate-y-1/2 text-ink-soft" />
        <input type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search questions"
          className="h-14 w-full rounded-full border border-line bg-surface pl-13 pr-5 text-base outline-none placeholder:text-ink-soft/70 focus-visible:border-leaf" style={{ paddingLeft: "3.25rem" }} />
      </label>
      <p aria-live="polite" className="sr-only">{shown.length} questions shown</p>
      {groups.length === 0 && <p className="mt-10 text-center text-ink-soft">Nothing matches “{term}”. Try another word, or email the team that sent you here.</p>}
      {groups.map((g) => (
        <section key={g} className="mt-10">
          <h2 className="display mb-3 text-xl font-semibold">{g}</h2>
          <Accordion type="single" collapsible className="space-y-3">
            {shown.filter((f) => f.group === g).map((f) => <AccordionItem key={f.q} value={f.q} className="rounded-3xl border-0 bg-surface-2/70 px-6"><AccordionTrigger>{f.q}</AccordionTrigger><AccordionContent>{f.a}</AccordionContent></AccordionItem>)}
          </Accordion>
        </section>
      ))}
    </div>
  );
}
