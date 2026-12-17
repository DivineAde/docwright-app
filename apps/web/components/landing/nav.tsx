"use client";
import { Button, Sheet } from "@docwright/ui";
import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useSignedIn } from "@/lib/session";
import { site } from "@/lib/site";
import { Brand } from "../brand";
import { ThemeToggle } from "../site/theme-toggle";

export function LandingNav() {
  const [open, setOpen] = useState(false);
  const [raised, setRaised] = useState(false);
  const signedIn = useSignedIn();
  const path = usePathname();
  useEffect(() => {
    const on = () => setRaised(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const current = (h: string) => (path === h || path.startsWith(h + "/") ? "page" : undefined);
  return (
    <header className={`sticky top-0 z-40 bg-surface/85 backdrop-blur-md transition-shadow duration-300 ${raised ? "shadow-[0_1px_0_var(--line)]" : ""}`}>
      <div className="mx-auto flex h-[4.5rem] max-w-6xl items-center justify-between px-5">
        <Brand />
        <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
          {site.nav.map((l) => (
            <Link key={l.href} href={l.href} aria-current={current(l.href)} className="rounded-full px-4 py-2 text-sm font-medium text-ink-soft transition-colors hover:text-ink aria-[current=page]:bg-surface-2 aria-[current=page]:text-ink">{l.label}</Link>
          ))}
        </nav>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <ThemeToggle />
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
          {[...site.nav, { label: "FAQ", href: "/faq" }].map((l) => <Link key={l.href} href={l.href} aria-current={current(l.href)} onClick={() => setOpen(false)} className="rounded-xl px-3 py-3 text-lg font-medium hover:bg-surface-2 aria-[current=page]:bg-surface-2">{l.label}</Link>)}
          <Link href={signedIn ? "/app" : "/login"} onClick={() => setOpen(false)} className="rounded-xl px-3 py-3 text-lg font-medium hover:bg-surface-2">{signedIn ? "Open app" : "Sign in"}</Link>
        </nav>
      </Sheet>
    </header>
  );
}
