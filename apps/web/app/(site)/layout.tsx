import type { ReactNode } from "react";
import { LandingNav } from "@/components/landing/nav";
import { SiteFooter } from "@/components/site/chrome";

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <div aria-hidden className="scroll-progress" />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-canvas">Skip to content</a>
      <LandingNav />
      <main id="main" className="overflow-x-clip">{children}</main>
      <SiteFooter />
    </>
  );
}
