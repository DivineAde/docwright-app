import { CtaBand, PageHero } from "@/components/site/chrome";
import { FaqList, type Faq } from "@/components/site/faq-list";

export const metadata = { title: "FAQ", description: "Answers to what people ask first about signing, proof and billing." };

const items: Faq[] = [
  { group: "Signing", q: "Are signatures from Docwright legally binding?", a: "In many countries an electronic signature is valid when the signer intends to sign and you can show who signed what and when. Docwright records that evidence for every document. Some documents, such as wills or certain property transfers, need other formalities in some places, so check the rules where you operate. This is not legal advice." },
  { group: "Signing", q: "Do my signers need an account?", a: "No. They open the link from the email, enter a one-time code sent to the same address, and sign. It works in a phone browser." },
  { group: "Signing", q: "Can people sign in a set order?", a: "Yes. People with the same step sign at the same time. A higher step waits until the lower ones have signed." },
  { group: "Proof", q: "What does the signed file include?", a: "The final PDF with the signatures placed on it, and a certificate listing each person, when they signed, and the hashes of the file and the audit trail." },
  { group: "Proof", q: "How do I prove a document hasn’t been altered?", a: "Upload the signed PDF to the verify page, or enter its verification code. Docwright recomputes the file’s SHA-256 and compares it with the one recorded when the document was sealed." },
  { group: "Proof", q: "Has Docwright been independently audited?", a: "Not yet. The security page lists what is built in and what we don’t claim." },
  { group: "Developers", q: "Can I test the API without sending real documents?", a: "Yes. Test API keys only see test documents, so you can build your integration without touching live ones." },
  { group: "Developers", q: "Can I embed signing in my own product?", a: "Yes. Your server creates a session for an allowed origin and the signing page mounts inside yours. Webhooks tell you when it’s done." },
  { group: "Billing", q: "What happens when I reach the free limit?", a: "You can keep signing and managing existing documents. Sending a new one needs a plan upgrade or the next month." },
  { group: "Billing", q: "Do the plans have different features?", a: "No. They differ only in how many documents you can send each month." },
];

export default function Faq() {
  return (
    <>
      <PageHero title={<>Questions People <span className="text-ink-soft/45">Ask First</span></>} lead="Short answers about signing, proof, the API and billing." />
      <section className="px-5 pb-24 pt-4"><div className="mx-auto max-w-3xl"><FaqList items={items} /></div></section>
      <CtaBand title="Still unsure? Try it on one document" />
    </>
  );
}
