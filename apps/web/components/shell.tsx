"use client";
import { ApiError, type Organization, type User } from "@docwright/api-client";
import { Alert, Button, cx, Loading, TextField } from "@docwright/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, FileText, LayoutDashboard, LayoutTemplate, LogOut, Menu, Moon, Settings, Terminal, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api, context, message } from "@/lib/api";
import { Brand } from "./brand";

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
    <form onSubmit={submit} className="mx-auto mt-24 w-full max-w-sm space-y-4 rounded-lg border-t-4 border-flag bg-paper p-6">
      <h1 className="text-xl font-semibold">Name your organization</h1>
      <p className="text-sm text-ink-soft">Documents, teammates and billing belong to an organization. Working alone? Use your own name.</p>
      {error && <Alert>{error}</Alert>}
      <TextField label="Organization name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      <Button type="submit" variant="primary">Create organization</Button>
    </form>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const qc = useQueryClient();
  const [chosen, setChosen] = useState<string>();
  const [open, setOpen] = useState(false);
  const me = useQuery({ queryKey: ["me"], queryFn: () => api<User>("GET", "/users/me"), retry: false });
  const orgs = useQuery({ queryKey: ["orgs"], enabled: !!me.data, queryFn: () => api<{ data: Organization[] }>("GET", "/organizations") });
  const unauthenticated = me.error instanceof ApiError && me.error.status === 401;
  useEffect(() => {
    if (unauthenticated) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [unauthenticated, path, router]);
  useEffect(() => {
    try { setChosen(localStorage.getItem("dw-org") ?? undefined); } catch {}
  }, []);
  useEffect(() => setOpen(false), [path]);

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
  function toggleTheme() {
    const el = document.documentElement;
    const dark = el.dataset.theme ? el.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    el.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("dw-theme", el.dataset.theme); } catch {}
  }

  return (
    <Ctx.Provider value={{ user: me.data, org }}>
      <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
        <header className="flex items-center justify-between bg-paper px-4 py-3 lg:hidden">
          <Brand href="/app" />
          <Button variant="ghost" aria-expanded={open} aria-label="Menu" onClick={() => setOpen(!open)}><Menu size={18} /></Button>
        </header>
        <aside className={cx("border-r border-rule bg-paper lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col", open ? "block" : "hidden")}>
          <div className="hidden px-5 py-5 lg:block"><Brand href="/app" /></div>
          <div className="px-3 pb-3">
            <label className="sr-only" htmlFor="org">Organization</label>
            <select id="org" className="w-full rounded-md border border-rule bg-paper px-2 py-1.5 text-sm" value={org.id} onChange={(e) => pick(e.target.value)}>
              {orgs.data.data.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>
          <nav aria-label="Main" className="space-y-0.5 pr-3">
            {nav.filter((n) => can(org.role, n.roles)).map((n) => {
              const active = n.href === "/app" ? path === n.href : path.startsWith(n.href);
              return (
                <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
                  className={cx("flex items-center gap-3 py-2 pl-5 text-sm", active ? "flag-tab font-medium" : "text-ink-soft hover:text-ink")}>
                  <n.icon size={16} aria-hidden /> {n.label}
                </Link>
              );
            })}
          </nav>
          <div className="mt-auto space-y-1 border-t border-rule p-3 text-sm">
            <p className="truncate px-2 text-ink-soft" title={me.data.email}>{me.data.email}</p>
            <div className="flex gap-1">
              <Button variant="ghost" onClick={signOut}><LogOut size={15} aria-hidden /> Sign out</Button>
              <Button variant="ghost" onClick={toggleTheme} aria-label="Switch light or dark theme"><Moon size={15} aria-hidden /></Button>
            </div>
          </div>
        </aside>
        <main className="min-w-0 px-4 py-6 sm:px-8 sm:py-8">{children}</main>
      </div>
    </Ctx.Provider>
  );
}

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
