"use client";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@docwright/ui";
import { Check } from "lucide-react";

const cases = [
  { id: "freelance", tab: "Freelancers", title: "Get the contract signed before the work starts", doc: "Design services agreement", people: ["You", "Client"], points: ["Reuse a template for every new client", "Reminders chase the signature for you", "The sealed PDF and certificate land in your documents"] },
  { id: "hiring", tab: "Hiring", title: "Offer letters that don’t wait in an inbox", doc: "Employment offer", people: ["HR", "Candidate"], points: ["Candidates sign from a phone, no account", "Set an expiry so old offers close themselves", "See who opened it and when"] },
  { id: "sales", tab: "Sales", title: "Close the deal while the call is still fresh", doc: "Master services agreement", people: ["Sales", "Buyer", "Legal"], points: ["Sign in order: buyer first, then legal", "Embed signing inside your own product", "Webhooks tell your CRM when it’s done"] },
  { id: "property", tab: "Property", title: "Leases and handover forms, signed by everyone", doc: "Tenancy agreement", people: ["Landlord", "Tenant", "Witness"], points: ["Several signers, one document", "Every action stays in the audit trail", "Anyone can verify the final PDF later"] },
] as const;

export function UseCases() {
  return (
    <Tabs defaultValue="freelance">
      <TabsList className="mx-auto flex w-fit max-w-full overflow-x-auto">
        {cases.map((c) => <TabsTrigger key={c.id} value={c.id}>{c.tab}</TabsTrigger>)}
      </TabsList>
      {cases.map((c) => (
        <TabsContent key={c.id} value={c.id} className="mt-8 outline-none">
          <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-8 rounded-[32px] bg-surface-2/70 p-6 sm:p-10 lg:grid-cols-[1fr_0.9fr]">
            <div>
              <h3 className="display text-[clamp(1.6rem,2.8vw,2.3rem)] font-medium leading-[1.1]">{c.title}</h3>
              <ul className="mt-6 space-y-3.5">
                {c.points.map((p) => <li key={p} className="flex items-center gap-3"><span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="size-3" strokeWidth={3} /></span>{p}</li>)}
              </ul>
            </div>
            <div className="rounded-3xl bg-surface p-6 shadow-lift">
              <p className="display text-lg font-semibold">{c.doc}</p>
              <div className="mt-4 space-y-2">{[88, 100, 72, 94].map((w, i) => <div key={i} className="h-2 rounded-full bg-surface-2" style={{ width: `${w}%` }} />)}</div>
              <ul className="mt-6 flex flex-wrap gap-2">
                {c.people.map((n, i) => <li key={n} className="flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-sm"><span className={`size-2 rounded-full ${i === 0 ? "bg-leaf" : "bg-line"}`} />{n}</li>)}
              </ul>
              <p className="mt-4 text-xs text-ink-soft">Example document</p>
            </div>
          </div>
        </TabsContent>
      ))}
    </Tabs>
  );
}
