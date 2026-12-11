// No "use client": Server Components call these while rendering.
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export type Variant = "primary" | "quiet" | "ghost" | "danger" | "flag";
export const buttonClass = (variant: Variant = "quiet") =>
  cx(
    "inline-flex items-center justify-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
    variant === "primary" && "bg-pen text-pen-ink hover:brightness-110",
    variant === "quiet" && "border border-rule bg-paper text-ink hover:border-ink-soft",
    variant === "ghost" && "text-ink-soft hover:bg-desk hover:text-ink",
    variant === "danger" && "border border-alert/40 bg-paper text-alert hover:bg-alert/10",
    variant === "flag" && "bg-flag text-flag-ink hover:brightness-95",
  );
