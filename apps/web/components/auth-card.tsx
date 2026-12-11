import type { ReactNode } from "react";
import { Brand } from "./brand";

export function AuthCard({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center px-4 py-10">
      <Brand />
      <div className="mt-8 w-full max-w-sm rounded-lg border-t-4 border-flag bg-paper p-6 shadow-lg">
        <h1 className="mb-5 text-xl font-semibold">{title}</h1>
        {children}
      </div>
      {footer && <div className="mt-5 text-sm text-ink-soft">{footer}</div>}
    </main>
  );
}
