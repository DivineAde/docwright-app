import { buttonClass } from "@docwright/ui/classes";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { HeroSheet } from "@/components/hero-sheet";

const steps = [
  ["Prepare", "Upload a PDF and drag signature, date and text fields to where they belong."],
  ["Send", "Set who signs first, who signs together and who only approves. Signers need no account."],
  ["Prove", "Get the signed PDF, a certificate with the full trail, and a public check that the file is unchanged."],
];

export default function Home() {
  return (
    <>
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-5">
        <Brand />
        <nav className="flex items-center gap-4 text-sm">
          <Link href="/verify">Verify a document</Link>
          <Link href="/developers">Developers</Link>
          <Link href="/login" className={buttonClass()}>Sign in</Link>
        </nav>
      </header>
      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-12 lg:grid-cols-2 lg:py-20">
          <div>
            <h1 className="font-display text-5xl leading-[1.05] tracking-tight sm:text-6xl">Get it signed, and be able to prove it.</h1>
            <p className="mt-5 max-w-md text-lg text-ink-soft">Docwright sends your documents for signature and keeps the evidence of who signed what, and when.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/register" className={buttonClass("primary")}>Create a free account</Link>
              <Link href="/developers" className={buttonClass()}>Use the API</Link>
            </div>
            <p className="mt-3 text-sm text-ink-soft">Five documents a month at no cost.</p>
          </div>
          <HeroSheet />
        </section>
        <section className="bg-paper">
          <ol className="mx-auto grid max-w-6xl gap-8 px-5 py-14 md:grid-cols-3">
            {steps.map(([title, body], i) => (
              <li key={title}>
                <span className="flag-tab inline-block py-1 pl-3 text-sm font-semibold">{i + 1}</span>
                <h2 className="mt-3 font-display text-2xl">{title}</h2>
                <p className="mt-1 text-ink-soft">{body}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>
      <footer className="mx-auto max-w-6xl px-5 py-8 text-sm text-ink-soft">
        Whether an electronic signature is valid depends on the country and the kind of document. Check the rules that apply to yours.
      </footer>
    </>
  );
}
