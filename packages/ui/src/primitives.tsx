"use client";
import * as AvatarP from "@radix-ui/react-avatar";
import * as CheckboxP from "@radix-ui/react-checkbox";
import * as LabelP from "@radix-ui/react-label";
import * as ProgressP from "@radix-ui/react-progress";
import * as SeparatorP from "@radix-ui/react-separator";
import * as SwitchP from "@radix-ui/react-switch";
import { Slot } from "@radix-ui/react-slot";
import { Check } from "lucide-react";
import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, TextareaHTMLAttributes } from "react";

import { buttonVariants, cx, type Size, type Variant } from "./classes";

export function Button({ variant, size, busy, asChild, children, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; busy?: boolean; asChild?: boolean }) {
  const C = asChild ? Slot : "button";
  return (
    <C type={asChild ? undefined : "button"} {...p} disabled={p.disabled || busy} aria-busy={busy || undefined} className={cx(buttonVariants({ variant, size }), className)}>
      {asChild ? children : <>
        {busy && <span aria-hidden className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
        {children}
      </>}
    </C>
  );
}

export const inputClass = "flex h-11 w-full rounded-xl border border-line bg-surface px-3.5 text-sm text-ink shadow-[0_1px_2px_rgb(var(--shadow-tint)/0.04)] transition-[border-color,box-shadow] placeholder:text-ink-soft/60 focus-visible:border-leaf focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/40 disabled:opacity-50 aria-[invalid=true]:border-danger aria-[invalid=true]:ring-danger/15";

export function Input({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx(inputClass, className)} />;
}
export function Textarea({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cx(inputClass, "h-auto min-h-24 py-2.5", className)} />;
}
export function Label({ className, ...p }: React.ComponentProps<typeof LabelP.Root>) {
  return <LabelP.Root {...p} className={cx("text-sm font-medium text-ink", className)} />;
}
export function Separator({ className, orientation = "horizontal", ...p }: React.ComponentProps<typeof SeparatorP.Root>) {
  return <SeparatorP.Root orientation={orientation} {...p} className={cx("shrink-0 bg-line", orientation === "horizontal" ? "h-px w-full" : "h-full w-px", className)} />;
}

export function Badge({ className, tone = "neutral", ...p }: HTMLAttributes<HTMLSpanElement> & { tone?: "neutral" | "accent" | "good" | "bad" | "warn" }) {
  const t = { neutral: "bg-surface-2 text-ink-soft", accent: "bg-primary/10 text-leaf", good: "bg-seal-soft text-seal", bad: "bg-danger-soft text-danger", warn: "bg-amber-soft text-ink" }[tone];
  return <span {...p} className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium", t, className)} />;
}

export function Card({ className, ...p }: HTMLAttributes<HTMLDivElement>) {
  return <div {...p} className={cx("rounded-2xl border border-line bg-surface shadow-lift", className)} />;
}

export function Skeleton({ className = "h-10" }: { className?: string }) {
  return <div aria-hidden className={cx("animate-pulse rounded-xl bg-surface-2", className)} />;
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join("") || "?";
  return (
    <AvatarP.Root className={cx("inline-flex size-8 shrink-0 select-none items-center justify-center overflow-hidden rounded-full bg-primary/10 text-xs font-semibold text-leaf", className)}>
      <AvatarP.Fallback>{initials}</AvatarP.Fallback>
    </AvatarP.Root>
  );
}

export function Checkbox({ className, ...p }: React.ComponentProps<typeof CheckboxP.Root>) {
  return (
    <CheckboxP.Root {...p} className={cx("flex size-5 shrink-0 items-center justify-center rounded-md border border-line bg-surface transition-colors data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground disabled:opacity-50", className)}>
      <CheckboxP.Indicator><Check className="size-3.5" strokeWidth={3} /></CheckboxP.Indicator>
    </CheckboxP.Root>
  );
}

export function Switch({ className, ...p }: React.ComponentProps<typeof SwitchP.Root>) {
  return (
    <SwitchP.Root {...p} className={cx("inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-line p-0.5 transition-colors data-[state=checked]:bg-primary disabled:opacity-50", className)}>
      <SwitchP.Thumb className="block size-5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-5" />
    </SwitchP.Root>
  );
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <ProgressP.Root value={value} className={cx("h-2 w-full overflow-hidden rounded-full bg-surface-2", className)}>
      <ProgressP.Indicator className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </ProgressP.Root>
  );
}

export const Kbd = ({ children }: { children: React.ReactNode }) => (
  <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-line bg-surface-2 px-1.5 font-sans text-[11px] font-medium text-ink-soft">{children}</kbd>
);
