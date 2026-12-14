import { Button } from "@docwright/ui";
import Link from "next/link";
import { Brand } from "@/components/brand";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center px-5 py-8">
      <Brand />
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <p className="display text-[clamp(6rem,22vw,12rem)] font-semibold leading-none text-leaf/20">404</p>
        <h1 className="display -mt-4 text-3xl font-semibold">There is no page here</h1>
        <p className="mt-3 max-w-sm text-ink-soft">Check the address, or head back to the start.</p>
        <Button asChild variant="primary" className="mt-8"><Link href="/">Go to the start</Link></Button>
      </div>
    </main>
  );
}
