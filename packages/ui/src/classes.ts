// No "use client": Server Components call these while rendering.
import { clsx, type ClassValue } from "clsx";
import { cva } from "class-variance-authority";
import { twMerge } from "tailwind-merge";

export const cx = (...c: ClassValue[]) => twMerge(clsx(c));

export type Variant = "primary" | "quiet" | "ghost" | "danger" | "light" | "dark";
export type Size = "sm" | "md" | "lg" | "icon";

export const buttonVariants = cva(
  "inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium transition-[background-color,color,box-shadow,transform,border-color] duration-200 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground shadow-[0_1px_0_rgb(255_255_255/0.5)_inset,0_6px_18px_-8px_color-mix(in_srgb,var(--accent)_90%,transparent)] hover:brightness-95",
        quiet: "border border-line bg-surface text-ink shadow-[0_1px_2px_rgb(var(--shadow-tint)/0.05)] hover:bg-surface-2",
        ghost: "text-ink-soft hover:bg-surface-2 hover:text-ink",
        danger: "border border-danger/30 bg-surface text-danger hover:bg-danger-soft",
        light: "bg-white text-[#0d100b] hover:bg-white/90",
        dark: "bg-ink text-canvas hover:opacity-90",
      },
      size: { sm: "h-8 px-3.5 text-[13px]", md: "h-10 px-5 text-sm", lg: "h-12 px-7 text-[15px]", icon: "size-9 p-0" },
    },
    defaultVariants: { variant: "quiet", size: "md" },
  },
);
export const buttonClass = (variant: Variant = "quiet", size: Size = "md") => buttonVariants({ variant, size });
