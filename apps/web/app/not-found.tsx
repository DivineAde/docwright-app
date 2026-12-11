import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg p-8">
      <h1 className="text-xl font-semibold">There is no page here</h1>
      <p className="mt-2 text-sm text-ink-soft">Check the address, or <Link className="text-pen underline" href="/">go to the start</Link>.</p>
    </main>
  );
}
