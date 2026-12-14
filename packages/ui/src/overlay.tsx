"use client";
import * as AccordionP from "@radix-ui/react-accordion";
import * as DialogP from "@radix-ui/react-dialog";
import * as DropdownP from "@radix-ui/react-dropdown-menu";
import * as PopoverP from "@radix-ui/react-popover";
import * as SelectP from "@radix-ui/react-select";
import * as TabsP from "@radix-ui/react-tabs";
import * as TooltipP from "@radix-ui/react-tooltip";
import { Command as Cmd } from "cmdk";
import { Check, ChevronDown, Plus, Search, X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { cx } from "./classes";

const pop = "z-50 overflow-hidden rounded-2xl border border-line bg-surface p-1.5 text-ink shadow-float data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95";

/* ---------- Dialog ---------- */
export function Dialog({ open, onOpenChange, title, description, children, wide }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: ReactNode; wide?: boolean }) {
  return (
    <DialogP.Root open={open} onOpenChange={onOpenChange}>
      <DialogP.Portal>
        <DialogP.Overlay className="fixed inset-0 z-40 bg-night/50 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogP.Content {...(description ? {} : { "aria-describedby": undefined })}
          className={cx("fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-line bg-surface p-7 text-ink shadow-float data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95", wide ? "max-w-2xl" : "max-w-lg")}>
          <DialogP.Title className="display text-xl font-semibold">{title}</DialogP.Title>
          {description && <DialogP.Description className="mt-1.5 text-sm leading-relaxed text-ink-soft">{description}</DialogP.Description>}
          <div className="mt-5">{children}</div>
          <DialogP.Close aria-label="Close" className="absolute right-4 top-4 inline-flex size-8 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"><X className="size-4" /></DialogP.Close>
        </DialogP.Content>
      </DialogP.Portal>
    </DialogP.Root>
  );
}

/* ---------- Sheet (side panel, used for mobile navigation) ---------- */
export function Sheet({ open, onOpenChange, title, side = "left", children }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; side?: "left" | "right"; children: ReactNode }) {
  return (
    <DialogP.Root open={open} onOpenChange={onOpenChange}>
      <DialogP.Portal>
        <DialogP.Overlay className="fixed inset-0 z-40 bg-night/50 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogP.Content aria-describedby={undefined}
          className={cx("fixed inset-y-0 z-50 flex w-[min(20rem,88vw)] flex-col bg-surface p-4 text-ink shadow-float duration-300 data-[state=open]:animate-in data-[state=closed]:animate-out", side === "left" ? "left-0 data-[state=open]:slide-in-from-left data-[state=closed]:slide-out-to-left" : "right-0 data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right")}>
          <DialogP.Title className="sr-only">{title}</DialogP.Title>
          {children}
        </DialogP.Content>
      </DialogP.Portal>
    </DialogP.Root>
  );
}

/* ---------- Dropdown menu ---------- */
export const DropdownMenu = DropdownP.Root;
export const DropdownMenuTrigger = DropdownP.Trigger;
export const DropdownMenuLabel = ({ className, ...p }: ComponentProps<typeof DropdownP.Label>) => <DropdownP.Label {...p} className={cx("px-3 py-1.5 text-xs font-medium text-ink-soft", className)} />;
export const DropdownMenuSeparator = ({ className, ...p }: ComponentProps<typeof DropdownP.Separator>) => <DropdownP.Separator {...p} className={cx("-mx-1.5 my-1.5 h-px bg-line", className)} />;
export function DropdownMenuContent({ className, sideOffset = 8, align = "end", ...p }: ComponentProps<typeof DropdownP.Content>) {
  return <DropdownP.Portal><DropdownP.Content sideOffset={sideOffset} align={align} {...p} className={cx(pop, "min-w-52", className)} /></DropdownP.Portal>;
}
export function DropdownMenuItem({ className, danger, ...p }: ComponentProps<typeof DropdownP.Item> & { danger?: boolean }) {
  return <DropdownP.Item {...p} className={cx("relative flex cursor-default select-none items-center gap-2.5 rounded-xl px-3 py-2 text-sm outline-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-2 [&_svg]:size-4 [&_svg]:text-ink-soft", danger && "text-danger [&_svg]:text-danger data-[highlighted]:bg-danger-soft", className)} />;
}
export function DropdownMenuRadioItem({ className, children, ...p }: ComponentProps<typeof DropdownP.RadioItem>) {
  return (
    <DropdownP.RadioItem {...p} className={cx("relative flex cursor-default select-none items-center rounded-xl py-2 pl-3 pr-9 text-sm outline-none data-[highlighted]:bg-surface-2", className)}>
      {children}
      <DropdownP.ItemIndicator className="absolute right-3"><Check className="size-4 text-leaf" /></DropdownP.ItemIndicator>
    </DropdownP.RadioItem>
  );
}
export const DropdownMenuRadioGroup = DropdownP.RadioGroup;

/* ---------- Select ---------- */
export type Option = { value: string; label: string };
export function Select({ value, onValueChange, options, placeholder, className, "aria-label": aria, id, disabled, tone }: { value: string; onValueChange: (v: string) => void; options: Option[]; placeholder?: string; className?: string; "aria-label"?: string; id?: string; disabled?: boolean; tone?: string }) {
  return (
    <SelectP.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectP.Trigger id={id} aria-label={aria} className={cx("inline-flex h-11 w-full items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3.5 text-sm text-ink shadow-[0_1px_2px_rgb(var(--shadow-tint)/0.04)] transition-[border-color,box-shadow] focus-visible:border-leaf focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/40 disabled:opacity-50 data-[placeholder]:text-ink-soft", className)}>
        <span className="flex min-w-0 items-center gap-2 truncate"><SelectP.Value placeholder={placeholder} />{tone && <i aria-hidden className="size-2 rounded-full" style={{ background: tone }} />}</span>
        <SelectP.Icon><ChevronDown className="size-4 text-ink-soft" /></SelectP.Icon>
      </SelectP.Trigger>
      <SelectP.Portal>
        <SelectP.Content position="popper" sideOffset={6} className={cx(pop, "max-h-72 min-w-[var(--radix-select-trigger-width)]")}>
          <SelectP.Viewport>
            {options.map((o) => (
              <SelectP.Item key={o.value} value={o.value} className="relative flex cursor-default select-none items-center rounded-xl py-2 pl-3 pr-9 text-sm outline-none data-[highlighted]:bg-surface-2">
                <SelectP.ItemText>{o.label}</SelectP.ItemText>
                <SelectP.ItemIndicator className="absolute right-3"><Check className="size-4 text-leaf" /></SelectP.ItemIndicator>
              </SelectP.Item>
            ))}
          </SelectP.Viewport>
        </SelectP.Content>
      </SelectP.Portal>
    </SelectP.Root>
  );
}

/* ---------- Popover / Tooltip ---------- */
export const Popover = PopoverP.Root;
export const PopoverTrigger = PopoverP.Trigger;
export function PopoverContent({ className, sideOffset = 8, ...p }: ComponentProps<typeof PopoverP.Content>) {
  return <PopoverP.Portal><PopoverP.Content sideOffset={sideOffset} {...p} className={cx(pop, "w-72 p-4", className)} /></PopoverP.Portal>;
}
export function Tip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <TooltipP.Provider delayDuration={250}>
      <TooltipP.Root>
        <TooltipP.Trigger asChild>{children}</TooltipP.Trigger>
        <TooltipP.Portal>
          <TooltipP.Content sideOffset={6} className="z-50 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium text-canvas shadow-lift data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95">{label}</TooltipP.Content>
        </TooltipP.Portal>
      </TooltipP.Root>
    </TooltipP.Provider>
  );
}

/* ---------- Tabs ---------- */
export const Tabs = TabsP.Root;
export const TabsContent = TabsP.Content;
export function TabsList({ className, ...p }: ComponentProps<typeof TabsP.List>) {
  return <TabsP.List {...p} className={cx("inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full bg-surface-2 p-1", className)} />;
}
export function TabsTrigger({ className, ...p }: ComponentProps<typeof TabsP.Trigger>) {
  return <TabsP.Trigger {...p} className={cx("whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium text-ink-soft transition-all hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[0_1px_3px_rgb(var(--shadow-tint)/0.15)]", className)} />;
}

/* ---------- Accordion ---------- */
export const Accordion = AccordionP.Root;
export function AccordionItem({ className, ...p }: ComponentProps<typeof AccordionP.Item>) {
  return <AccordionP.Item {...p} className={cx("border-b border-line", className)} />;
}
export function AccordionTrigger({ className, children, ...p }: ComponentProps<typeof AccordionP.Trigger>) {
  return (
    <AccordionP.Header className="flex">
      <AccordionP.Trigger {...p} className={cx("group flex flex-1 items-center justify-between gap-4 py-5 text-left text-base font-medium transition-colors hover:text-leaf", className)}>
        {children}
        <Plus aria-hidden className="size-5 shrink-0 text-ink-soft transition-transform duration-300 group-data-[state=open]:rotate-45" />
      </AccordionP.Trigger>
    </AccordionP.Header>
  );
}
export function AccordionContent({ className, children, ...p }: ComponentProps<typeof AccordionP.Content>) {
  return (
    <AccordionP.Content {...p} className="overflow-hidden text-[15px] leading-relaxed text-ink-soft data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0">
      <div className={cx("pb-5 pr-10", className)}>{children}</div>
    </AccordionP.Content>
  );
}

/* ---------- Command palette ---------- */
export function CommandDialog({ open, onOpenChange, children, label = "Command palette" }: { open: boolean; onOpenChange: (o: boolean) => void; children: ReactNode; label?: string }) {
  return (
    <DialogP.Root open={open} onOpenChange={onOpenChange}>
      <DialogP.Portal>
        <DialogP.Overlay className="fixed inset-0 z-50 bg-night/50 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogP.Content aria-describedby={undefined} className="fixed left-1/2 top-[14vh] z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-3xl border border-line bg-surface text-ink shadow-float data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95">
          <DialogP.Title className="sr-only">{label}</DialogP.Title>
          <Cmd label={label} className="flex flex-col">{children}</Cmd>
        </DialogP.Content>
      </DialogP.Portal>
    </DialogP.Root>
  );
}
export function CommandInput(p: ComponentProps<typeof Cmd.Input>) {
  return (
    <div className="flex items-center gap-3 border-b border-line px-5">
      <Search aria-hidden className="size-4 text-ink-soft" />
      <Cmd.Input {...p} className="h-14 w-full bg-transparent text-[15px] outline-none focus-visible:outline-none placeholder:text-ink-soft/70" />
    </div>
  );
}
export const CommandList = ({ className, ...p }: ComponentProps<typeof Cmd.List>) => <Cmd.List {...p} className={cx("max-h-80 overflow-y-auto p-2", className)} />;
export const CommandEmpty = (p: ComponentProps<typeof Cmd.Empty>) => <Cmd.Empty {...p} className="px-4 py-10 text-center text-sm text-ink-soft" />;
export const CommandGroup = ({ className, ...p }: ComponentProps<typeof Cmd.Group>) => <Cmd.Group {...p} className={cx("[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-ink-soft", className)} />;
export const CommandItem = ({ className, ...p }: ComponentProps<typeof Cmd.Item>) => <Cmd.Item {...p} className={cx("flex cursor-default items-center gap-3 rounded-xl px-3 py-2.5 text-sm data-[selected=true]:bg-surface-2 [&_svg]:size-4 [&_svg]:text-ink-soft", className)} />;
