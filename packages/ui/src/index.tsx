"use client";
// Shared primitives (shadcn-style: Radix + class-variance-authority + Tailwind tokens).
// Feature code composes these instead of restyling its own.
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { Toaster as Sonner, toast as sonnerToast } from "sonner";

import { Button, Skeleton, inputClass } from "./primitives";
import { Dialog, Select, type Option } from "./overlay";
import { buttonClass, buttonVariants, cx, type Variant } from "./classes";

export * from "./primitives";
export * from "./overlay";
export { buttonClass, buttonVariants, cx };
export type { Variant };

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: (p: { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string; className: string }) => ReactNode }) {
  const id = useId();
  const note = error || hint;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-ink">{label}</label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": note ? id + "n" : undefined, className: inputClass })}
      {note && <p id={id + "n"} className={cx("text-xs", error ? "text-danger" : "text-ink-soft")}>{note}</p>}
    </div>
  );
}

export function TextField({ label, error, hint, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string }) {
  return <Field label={label} error={error} hint={hint}>{(a) => <input {...a} {...p} />}</Field>;
}

export function SelectField({ label, value, onValueChange, options, hint }: { label: string; value: string; onValueChange: (v: string) => void; options: Option[]; hint?: string }) {
  return <Field label={label} hint={hint}>{(a) => <Select id={a.id} value={value} onValueChange={onValueChange} options={options} />}</Field>;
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
  completed: "bg-seal-soft text-seal", succeeded: "bg-seal-soft text-seal",
  declined: "bg-danger-soft text-danger", failed: "bg-danger-soft text-danger", voided: "bg-danger-soft text-danger", expired: "bg-danger-soft text-danger",
  sent: "bg-primary/10 text-leaf", partially_signed: "bg-primary/10 text-leaf", retrying: "bg-primary/10 text-leaf",
};
export function Status({ value }: { value: string }) {
  const label = value.replace(/_/g, " ");
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium", tones[value] ?? "bg-surface-2 text-ink-soft")}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {label[0].toUpperCase() + label.slice(1)}
    </span>
  );
}

export const Loading = ({ label = "Loading" }: { label?: string }) => (
  <div role="status" className="space-y-3"><span className="sr-only">{label}</span><Skeleton /><Skeleton /><Skeleton className="h-10 w-2/3" /></div>
);

export function Empty({ title, children, action, icon }: { title: string; children?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="rounded-3xl border border-dashed border-line bg-surface/60 px-6 py-14 text-center">
      {icon && <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-leaf [&_svg]:size-5">{icon}</div>}
      <p className="display text-lg font-semibold text-ink">{title}</p>
      {children && <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-ink-soft">{children}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function Alert({ children, onRetry, tone = "alert" }: { children: ReactNode; onRetry?: () => void; tone?: "alert" | "info" | "good" }) {
  const Icon = tone === "alert" ? AlertTriangle : tone === "good" ? CheckCircle2 : Info;
  return (
    <div role={tone === "alert" ? "alert" : "status"} className={cx("flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm", tone === "alert" ? "bg-danger-soft text-danger" : tone === "good" ? "bg-seal-soft text-seal" : "bg-primary/10 text-ink")}>
      <span className="flex items-start gap-2.5"><Icon aria-hidden className="mt-0.5 size-4 shrink-0" /><span>{children}</span></span>
      {onRetry && <Button size="sm" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

// Toasts are for brief confirmations only; errors that need action stay inline.
export const toast = (m: string) => sonnerToast(m);
export function Toaster() {
  return (
    <Sonner position="bottom-right" closeButton={false} toastOptions={{ classNames: { toast: "!rounded-2xl !border !border-line !font-sans !text-sm !shadow-[var(--shadow-float)]" } }}
      style={{ "--normal-bg": "var(--surface)", "--normal-text": "var(--ink)", "--normal-border": "var(--line)" } as React.CSSProperties} />
  );
}
