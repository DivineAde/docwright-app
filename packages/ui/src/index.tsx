"use client";
// Shared primitives. Feature code composes these instead of restyling its own.
import * as D from "@radix-ui/react-dialog";
import { useEffect, useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";

import { buttonClass, cx, type Variant } from "./classes";
export { buttonClass, cx };

export function Button({ variant, busy, children, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button type="button" {...p} disabled={p.disabled || busy} aria-busy={busy || undefined} className={cx(buttonClass(variant), className)}>
      {busy && <span aria-hidden className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  );
}

export const inputClass = "w-full rounded-md border border-rule bg-paper px-3 py-2 text-sm text-ink placeholder:text-ink-soft/70 aria-[invalid=true]:border-alert";

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: (p: { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string; className: string }) => ReactNode }) {
  const id = useId();
  const note = error || hint;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-ink">{label}</label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": note ? id + "n" : undefined, className: inputClass })}
      {note && <p id={id + "n"} className={cx("text-xs", error ? "text-alert" : "text-ink-soft")}>{note}</p>}
    </div>
  );
}

export function TextField({ label, error, hint, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string }) {
  return <Field label={label} error={error} hint={hint}>{(a) => <input {...a} {...p} />}</Field>;
}

export function SelectField({ label, children, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return <Field label={label}>{(a) => <select {...a} {...p}>{children}</select>}</Field>;
}

export function Dialog({ open, onOpenChange, title, description, children }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: ReactNode }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/50" />
        <D.Content {...(description ? {} : { "aria-describedby": undefined })} className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border-t-4 border-flag bg-paper p-6 text-ink shadow-2xl">
          <D.Title className="text-lg font-semibold">{title}</D.Title>
          {description && <D.Description className="mt-1 text-sm text-ink-soft">{description}</D.Description>}
          <div className="mt-4">{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function Confirm({ open, onOpenChange, title, description, action, onConfirm, busy }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description: string; action: string; onConfirm: () => void; busy?: boolean }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title} description={description}>
      <div className="flex justify-end gap-2">
        <Button onClick={() => onOpenChange(false)}>Keep it</Button>
        <Button variant="danger" busy={busy} onClick={onConfirm}>{action}</Button>
      </div>
    </Dialog>
  );
}

const tones: Record<string, string> = {
  completed: "text-sealed", succeeded: "text-sealed",
  declined: "text-alert", failed: "text-alert", voided: "text-alert", expired: "text-alert",
  sent: "text-pen", partially_signed: "text-pen", retrying: "text-pen",
};
export function Status({ value }: { value: string }) {
  const label = value.replace(/_/g, " ");
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap text-sm", tones[value] ?? "text-ink-soft")}>
      <span aria-hidden className="size-2 rounded-full bg-current" />
      {label[0].toUpperCase() + label.slice(1)}
    </span>
  );
}

export const Skeleton = ({ className = "h-10" }: { className?: string }) => <div aria-hidden className={cx("animate-pulse rounded-md bg-rule/60", className)} />;
export const Loading = ({ label = "Loading" }: { label?: string }) => (
  <div role="status" className="space-y-3"><span className="sr-only">{label}</span><Skeleton /><Skeleton /><Skeleton className="h-10 w-2/3" /></div>
);

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-rule px-6 py-12 text-center">
      <p className="font-medium text-ink">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-sm text-ink-soft">{children}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function Alert({ children, onRetry, tone = "alert" }: { children: ReactNode; onRetry?: () => void; tone?: "alert" | "info" | "good" }) {
  return (
    <div role={tone === "alert" ? "alert" : "status"} className={cx("flex flex-wrap items-center justify-between gap-3 rounded-md border-l-4 bg-paper px-4 py-3 text-sm text-ink", tone === "alert" ? "border-alert" : tone === "good" ? "border-sealed" : "border-pen")}>
      <span>{children}</span>
      {onRetry && <Button onClick={onRetry}>Try again</Button>}
    </div>
  );
}

// Toasts are for brief confirmations only; errors that need action stay inline.
let push: (m: string) => void = () => {};
export const toast = (m: string) => push(m);
export function Toaster() {
  const [items, set] = useState<{ id: number; m: string }[]>([]);
  useEffect(() => {
    let n = 0;
    push = (m) => {
      const id = ++n;
      set((l) => [...l, { id, m }]);
      setTimeout(() => set((l) => l.filter((t) => t.id !== id)), 3500);
    };
  }, []);
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[60] space-y-2">
      {items.map((t) => <div key={t.id} className="rounded-md bg-ink px-4 py-2.5 text-sm text-paper shadow-lg">{t.m}</div>)}
    </div>
  );
}
