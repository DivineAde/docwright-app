"use client";
import { Button, Sheet } from "@docwright/ui";
import { Menu } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useSignedIn } from "@/lib/session";
import { Brand } from "../brand";

const links = [["How it works", "#how"], ["Features", "#features"], ["Proof", "#proof"], ["Developers", "#developers"], ["Plans", "#plans"], ["FAQ", "#faq"]] as const;

export function LandingNav() {
  const [open, setOpen] = useState(false);
  const signedIn = useSignedIn();
  return (
    <header className="sticky top-0 z-40 bg-surface/85 backdrop-blur-md">
      <div className="mx-auto flex h-[4.5rem] max-w-6xl items-center justify-between px-5">
        <Brand />
        <nav aria-label="Primary" className="hidden items-center gap-9 lg:flex">
          {links.slice(0, 5).map(([l, h]) => <a key={h} href={h} className="text-sm font-medium text-ink-soft transition-colors hover:text-ink">{l}</a>)}
        </nav>
        <div className="flex items-center gap-2">
          {signedIn ? (
            <Button asChild variant="primary" size="sm"><Link href="/app">Open app</Link></Button>
          ) : (<>
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex"><Link href="/login">Sign in</Link></Button>
            <Button asChild variant="primary" size="sm"><Link href="/register">Get started</Link></Button>
          </>)}
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}><Menu /></Button>
        </div>
      </div>
      <Sheet open={open} onOpenChange={setOpen} title="Menu" side="right">
        <Brand />
        <nav className="mt-8 flex flex-col gap-1">
          {links.map(([l, h]) => <a key={h} href={h} onClick={() => setOpen(false)} className="rounded-xl px-3 py-3 text-lg font-medium hover:bg-surface-2">{l}</a>)}
          <Link href={signedIn ? "/app" : "/login"} className="rounded-xl px-3 py-3 text-lg font-medium hover:bg-surface-2">{signedIn ? "Open app" : "Sign in"}</Link>
        </nav>
      </Sheet>
    </header>
  );
}
