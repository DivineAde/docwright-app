"use client";
import { Alert, Button, Confirm, inputClass, Loading, toast } from "@docwright/ui";
import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { can, PageHeader, useSession } from "@/components/shell";
import { api, formatDate, message } from "@/lib/api";

const ROLES = ["admin", "manager", "member", "viewer", "billing_admin"];
interface Member { user_id: string; name: string; email: string; role: string }

export default function Team() {
  const { org, user } = useSession();
  const manage = can(org.role, "owner admin");
  const list = useQuery({ queryKey: ["members"], queryFn: () => api<{ data: Member[]; invitations: { id: string; email: string; role: string; expires_at: string }[] }>("GET", "/organization/members") });
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<Member>();
  const [owner, setOwner] = useState<Member>();
  async function run(fn: () => Promise<unknown>, ok: string) {
    setError("");
    try { await fn(); toast(ok); } catch (e) { setError(message(e)); }
    list.refetch();
  }
  const invite = (e: FormEvent) => {
    e.preventDefault();
    run(async () => { await api("POST", "/organization/invitations", { body: { email, role } }); setEmail(""); }, "Invitation sent");
  };
  return (
    <>
      <PageHeader title="Team" />
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      {manage && (
        <form onSubmit={invite} className="mb-5 flex flex-wrap gap-2 rounded-lg bg-paper p-4">
          <input aria-label="Email to invite" placeholder="colleague@company.com" type="email" required className={`${inputClass} !w-72 max-w-full`} value={email} onChange={(e) => setEmail(e.target.value)} />
          <select aria-label="Role" className={`${inputClass} !w-auto`} value={role} onChange={(e) => setRole(e.target.value)}>{ROLES.map((r) => <option key={r} value={r}>{r.replace("_", " ")}</option>)}</select>
          <Button type="submit" variant="primary">Send invitation</Button>
        </form>
      )}
      {list.error ? <Alert onRetry={() => list.refetch()}>{message(list.error)}</Alert> : list.isPending ? <Loading /> : (
        <ul className="divide-y divide-rule rounded-lg bg-paper">
          {list.data.data.map((m) => (
            <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div><p className="font-medium">{m.name}{m.user_id === user.id ? " (you)" : ""}</p><p className="text-sm text-ink-soft">{m.email}</p></div>
              {manage && m.role !== "owner" ? (
                <div className="flex flex-wrap gap-2">
                  <select aria-label={`Role for ${m.name}`} className={`${inputClass} !w-auto`} value={m.role} onChange={(e) => run(() => api("PATCH", `/organization/members/${m.user_id}`, { body: { role: e.target.value } }), "Role changed")}>
                    {ROLES.map((r) => <option key={r} value={r}>{r.replace("_", " ")}</option>)}
                  </select>
                  {org.role === "owner" && <Button variant="ghost" onClick={() => setOwner(m)}>Make owner</Button>}
                  <Button variant="danger" onClick={() => setRemoving(m)}>Remove</Button>
                </div>
              ) : <span className="text-sm text-ink-soft">{m.role.replace("_", " ")}</span>}
            </li>
          ))}
          {list.data.invitations.map((i) => (
            <li key={i.id} className="flex justify-between gap-2 px-4 py-3 text-sm text-ink-soft"><span>{i.email} invited as {i.role.replace("_", " ")}</span><span>Expires {formatDate(i.expires_at)}</span></li>
          ))}
        </ul>
      )}
      <Confirm open={!!removing} onOpenChange={() => setRemoving(undefined)} title={`Remove ${removing?.name}?`} description="They lose access to this organization immediately." action="Remove"
        onConfirm={() => { run(() => api("DELETE", `/organization/members/${removing!.user_id}`), "Member removed"); setRemoving(undefined); }} />
      <Confirm open={!!owner} onOpenChange={() => setOwner(undefined)} title={`Make ${owner?.name} the owner?`} description="You will become an admin. Only the new owner can move ownership back." action="Transfer ownership"
        onConfirm={() => { run(() => api("POST", "/organization/transfer-ownership", { body: { user_id: owner!.user_id } }), "Ownership transferred"); setOwner(undefined); }} />
    </>
  );
}
