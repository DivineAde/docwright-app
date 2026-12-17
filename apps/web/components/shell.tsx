"use client";
import { ApiError, type Organization, type User } from "@docwright/api-client";
import { Alert, Avatar, Button, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, cx, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger, Kbd, Loading, Sheet, TextField } from "@docwright/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronsUpDown, CreditCard, FileText, LayoutDashboard, LayoutTemplate, LogOut, Menu, Monitor, Moon, PanelLeftClose, PanelLeftOpen, Search, Settings, Sun, Terminal, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api, context, message } from "@/lib/api";
import { applyTheme, readTheme, type ThemeChoice } from "@/lib/theme";
import { Brand, Mark } from "./brand";

interface Session { user: User; org: Organization }
const Ctx = createContext<Session | null>(null);
export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession outside the app shell");
  return v;
}

// Navigation mirrors the server's role policy; the server still decides.
const nav = [
  { href: "/app", label: "Overview", icon: LayoutDashboard, roles: "*" },
  { href: "/app/documents", label: "Documents", icon: FileText, roles: "owner admin manager member viewer" },
  { href: "/app/templates", label: "Templates", icon: LayoutTemplate, roles: "owner admin manager member viewer" },
  { href: "/app/team", label: "Team", icon: Users, roles: "*" },
  { href: "/app/developers", label: "Developers", icon: Terminal, roles: "owner admin" },
  { href: "/app/billing", label: "Billing", icon: CreditCard, roles: "owner billing_admin" },
  { href: "/app/settings", label: "Settings", icon: Settings, roles: "*" },
];
export const can = (role: string, roles: string) => roles === "*" || roles.split(" ").includes(role);

function NewOrganization({ onDone }: { onDone: (id: string) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      onDone((await api<Organization>("POST", "/organizations", { body: { name } })).id);
    } catch (err) {
      setError(message(err));
    }
  }
  return (
    <form onSubmit={submit} className="mx-auto mt-24 w-[calc(100%-2rem)] max-w-md space-y-4 rounded-3xl border border-line bg-surface p-8 shadow-float">
      <h1 className="display text-2xl font-semibold">Name your organization</h1>
      <p className="text-sm text-ink-soft">Documents, teammates and billing belong to an organization. Working alone? Use your own name.</p>
      {error && <Alert>{error}</Alert>}
      <TextField label="Organization name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      <Button type="submit" variant="primary">Create organization</Button>
    </form>
  );
}

function NavLinks({ role, path, compact }: { role: string; path: string; compact?: boolean }) {
  return (
    <nav aria-label="Main" className="space-y-1">
      {nav.filter((n) => can(role, n.roles)).map((n) => {
        const active = n.href === "/app" ? path === n.href : path.startsWith(n.href);
        return (
          <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined} aria-label={compact ? n.label : undefined} title={compact ? n.label : undefined}
            className={cx("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors", compact && "justify-center px-0", active ? "bg-primary/10 text-leaf" : "text-ink-soft hover:bg-surface-2 hover:text-ink")}>
            <n.icon className="size-[18px]" aria-hidden /> {!compact && n.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const qc = useQueryClient();
  const [chosen, setChosen] = useState<string>();
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [theme, setThemeState] = useState<ThemeChoice>("system");
  const me = useQuery({ queryKey: ["me"], queryFn: () => api<User>("GET", "/users/me"), retry: false });
  const orgs = useQuery({ queryKey: ["orgs"], enabled: !!me.data, queryFn: () => api<{ data: Organization[] }>("GET", "/organizations") });
  const unauthenticated = me.error instanceof ApiError && me.error.status === 401;
  useEffect(() => {
    if (unauthenticated) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [unauthenticated, path, router]);
  useEffect(() => {
    try { setChosen(localStorage.getItem("dw-org") ?? undefined); } catch {}
    setThemeState(readTheme());
    try { setCollapsed(localStorage.getItem("dw-nav") === "min"); } catch {}
  }, []);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((v) => !v); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  if (me.error && !unauthenticated) return <main className="p-6"><Alert onRetry={() => me.refetch()}>{message(me.error)}</Alert></main>;
  if (orgs.error) return <main className="p-6"><Alert onRetry={() => orgs.refetch()}>{message(orgs.error)}</Alert></main>;
  if (!me.data || !orgs.data) return <main className="mx-auto max-w-xl p-10"><Loading /></main>;

  context.csrf = me.data.csrf_token;
  const org = orgs.data.data.find((o) => o.id === chosen) ?? orgs.data.data[0];
  context.organization = org?.id;
  const pick = (id: string) => {
    try { localStorage.setItem("dw-org", id); } catch {}
    context.organization = id;
    setChosen(id);
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" && q.queryKey[0] !== "orgs" });
    router.push("/app");
  };
  if (!org) return <NewOrganization onDone={async (id) => { await orgs.refetch(); pick(id); }} />;

  async function signOut() {
    await api("POST", "/auth/logout").catch(() => {});
    context.csrf = context.organization = undefined;
    qc.clear();
    router.push("/login");
  }
  const setTheme = (t: string) => { applyTheme(t as ThemeChoice); setThemeState(t as ThemeChoice); };
  const toggleNav = () => setCollapsed((v) => { try { localStorage.setItem("dw-nav", v ? "full" : "min"); } catch {} return !v; });
  const go = (href: string) => { setPalette(false); router.push(href); };
  const items = nav.filter((n) => can(org.role, n.roles));

  const orgMenuFor = (compact: boolean) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Switch organization" title={compact ? org.name : undefined} className={cx("flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-2.5 text-left shadow-[0_1px_2px_rgb(var(--shadow-tint)/0.05)] transition-colors hover:bg-surface-2", compact && "justify-center p-1.5")}>
          <Avatar name={org.name} className="size-9 rounded-xl" />
          {!compact && <><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{org.name}</span><span className="block truncate text-xs capitalize text-ink-soft">{org.role.replace("_", " ")}</span></span>
          <ChevronsUpDown className="size-4 text-ink-soft" aria-hidden /></>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Organizations</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={org.id} onValueChange={pick}>
          {orgs.data.data.map((o) => <DropdownMenuRadioItem key={o.id} value={o.id}>{o.name}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const userMenuFor = (compact: boolean) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Account menu" className={cx("flex w-full items-center gap-3 rounded-2xl p-2 text-left transition-colors hover:bg-surface-2", compact && "justify-center")}>
          <Avatar name={me.data.name || me.data.email} />
          {!compact && <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{me.data.name || "Account"}</span><span className="block truncate text-xs text-ink-soft">{me.data.email}</span></span>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-64">
        <DropdownMenuLabel>Theme</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
          <DropdownMenuRadioItem value="light" onSelect={(e) => e.preventDefault()}><Sun className="mr-2 size-4" /> Light</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark" onSelect={(e) => e.preventDefault()}><Moon className="mr-2 size-4" /> Dark</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system" onSelect={(e) => e.preventDefault()}><Monitor className="mr-2 size-4" /> Match system</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOut}><LogOut /> Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const orgMenu = orgMenuFor(false);
  const userMenu = userMenuFor(false);
  const search = (compact: boolean) => (
    <button type="button" aria-label="Search" title={compact ? "Search" : undefined} onClick={() => setPalette(true)} className={cx("flex w-full items-center gap-2.5 rounded-xl bg-surface-2 px-3 py-2 text-sm text-ink-soft transition-colors hover:text-ink", compact && "justify-center px-0 py-2.5")}>
      <Search className="size-4" aria-hidden /> {!compact && <><span className="flex-1 text-left">Search</span> <Kbd>⌘K</Kbd></>}
    </button>
  );

  return (
    <Ctx.Provider value={{ user: me.data, org }}>
      <div className={cx("min-h-dvh transition-[grid-template-columns] duration-300 lg:grid", collapsed ? "lg:grid-cols-[4.75rem_1fr]" : "lg:grid-cols-[17rem_1fr]")}>
        <header className="glass sticky top-3 z-30 mx-3 mt-3 flex items-center justify-between rounded-full py-2 pl-5 pr-2 lg:hidden">
          <Brand href="/app" />
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" aria-label="Search" onClick={() => setPalette(true)}><Search /></Button>
            <Button variant="ghost" size="icon" aria-label="Open menu" onClick={() => setOpen(true)}><Menu /></Button>
          </div>
        </header>
        <Sheet open={open} onOpenChange={setOpen} title="Navigation">
          <div className="space-y-4"><Brand href="/app" />{orgMenu}</div>
          <div className="mt-6 flex-1 overflow-y-auto"><NavLinks role={org.role} path={path} /></div>
          <div className="border-t border-line pt-3">{userMenu}</div>
        </Sheet>
        <aside aria-label="Sidebar" className={cx("hidden overflow-x-clip border-r border-line bg-surface/70 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:gap-5 lg:p-4", collapsed && "lg:items-stretch lg:px-3")}>
          <div className={cx("flex items-center pt-2", collapsed ? "flex-col gap-3" : "justify-between px-2")}>
            {collapsed ? <Link href="/app" aria-label="Docwright home"><Mark /></Link> : <Brand href="/app" />}
            <Button variant="ghost" size="icon" aria-label={collapsed ? "Expand sidebar" : "Minimize sidebar"} aria-pressed={collapsed} title={collapsed ? "Expand sidebar" : "Minimize sidebar"} onClick={toggleNav} className="size-8 text-ink-soft">
              {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </Button>
          </div>
          {orgMenuFor(collapsed)}
          {search(collapsed)}
          <div className="flex-1 overflow-y-auto"><NavLinks role={org.role} path={path} compact={collapsed} /></div>
          <div className="border-t border-line pt-3">{userMenuFor(collapsed)}</div>
        </aside>
        <main className="min-w-0 px-4 py-6 sm:px-8 sm:py-10 lg:px-12"><div className="mx-auto max-w-6xl">{children}</div></main>
      </div>
      <CommandDialog open={palette} onOpenChange={setPalette}>
        <CommandInput placeholder="Go to a page or run an action" />
        <CommandList>
          <CommandEmpty>Nothing matches that.</CommandEmpty>
          <CommandGroup heading="Go to">
            {items.map((n) => <CommandItem key={n.href} value={n.label} onSelect={() => go(n.href)}><n.icon /> {n.label}</CommandItem>)}
          </CommandGroup>
          <CommandGroup heading="Actions">
            <CommandItem value="Upload a document" onSelect={() => go("/app/documents")}><FileText /> Upload a document</CommandItem>
            <CommandItem value="Switch to dark theme" onSelect={() => { setTheme("dark"); setPalette(false); }}><Moon /> Switch to dark theme</CommandItem>
            <CommandItem value="Switch to light theme" onSelect={() => { setTheme("light"); setPalette(false); }}><Sun /> Switch to light theme</CommandItem>
            <CommandItem value="Sign out" onSelect={signOut}><LogOut /> Sign out</CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </Ctx.Provider>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="display text-3xl font-semibold sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1.5 text-[15px] text-ink-soft">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
