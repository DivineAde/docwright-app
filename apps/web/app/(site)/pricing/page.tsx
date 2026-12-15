import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@docwright/ui";
import { CtaBand, PageHero, h2 } from "@/components/site/chrome";
import { PlanPicker } from "@/components/site/plan-picker";

export const metadata = { title: "Pricing", description: "Start free. Pay when you send more. Every plan has the same features." };

const billing: [string, string][] = [
  ["Do the plans have different features?", "No. Every plan has the same features. They differ only in how many documents you can send each month."],
  ["What counts as a send?", "Each time you send a document out for signature. Signing, downloading and verifying are not limited."],
  ["What happens when I reach the limit?", "You can keep signing and managing existing documents. Sending a new one needs a plan upgrade or the next month."],
  ["How do I pay?", "Checkout is handled by Paystack or Flutterwave, and you see the price in your own currency before you pay."],
];

export default function Pricing() {
  return (
    <>
      <PageHero title={<>Start Free. <span className="text-ink-soft/45">Pay When You Send More</span></>} lead="Every plan has the same features. Tell us roughly how much you send and we’ll show the plan that fits." />
      <section className="px-5 pb-24 pt-6"><div className="mx-auto max-w-6xl"><PlanPicker /></div></section>
      <section className="px-5 pb-24">
        <div className="mx-auto max-w-3xl">
          <h2 className={`${h2} reveal text-center`}>About Billing</h2>
          <Accordion type="single" collapsible className="mt-10 space-y-3">
            {billing.map(([q, a]) => <AccordionItem key={q} value={q} className="rounded-3xl border-0 bg-surface-2/70 px-6"><AccordionTrigger>{q}</AccordionTrigger><AccordionContent>{a}</AccordionContent></AccordionItem>)}
          </Accordion>
        </div>
      </section>
      <CtaBand title="Try the free plan on a real document" />
    </>
  );
}
