"use client";
import type { Billing } from "@docwright/api-client";
import { Alert, Button, Empty, inputClass, Loading, Status } from "@docwright/ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/shell";
import { api, formatDate, message, money } from "@/lib/api";

export default function BillingPage() {
  const sub = useQuery({ queryKey: ["billing"], queryFn: () => api<Billing>("GET", "/billing/subscription") });
  const [interval, setIntervalValue] = useState("month");
  const [choice, setChoice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  // Coming back from checkout proves nothing; the server asks the provider.
  useEffect(() => {
    const ref = new URLSearchParams(location.search).get("reference");
    if (ref) api("POST", `/billing/transactions/${encodeURIComponent(ref)}/refresh`).catch((e) => setError(message(e))).finally(() => sub.refetch());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (sub.error) return <Alert onRetry={() => sub.refetch()}>{message(sub.error)}</Alert>;
  if (!sub.data) return <Loading />;
  const b = sub.data;
  const options = b.providers.flatMap((p) => p.currencies.map((c) => ({ provider: p.id, currency: c, id: `${p.id}:${c}` })));
  const picked = options.find((o) => o.id === choice) ?? options[0];

  async function checkout(plan: string) {
    setBusy(plan);
    setError("");
    try {
      const out = await api<{ checkout_url: string }>("POST", "/billing/checkout", { body: { plan, interval, currency: picked.currency, provider: picked.provider }, idempotencyKey: crypto.randomUUID() });
      window.location.assign(out.checkout_url);
    } catch (e) {
      setError(message(e));
      setBusy("");
    }
  }

  return (
    <>
      <PageHeader title="Billing" />
      <div className="space-y-5">
        {error && <Alert>{error}</Alert>}
        <p className="rounded-lg bg-paper p-4 text-sm">
          You are on the <strong>{b.plan}</strong> plan{b.expires_at && b.plan !== "free" ? ` until ${formatDate(b.expires_at)}` : ""}.{" "}
          {b.sends_this_month} sent this month{b.send_limit ? ` of ${b.send_limit}` : ""}. Paid plans do not renew automatically.
        </p>
        {!options.length ? <Alert tone="info">No payment provider is set up on this server. Add a Paystack or Flutterwave secret key to sell plans.</Alert> : (
          <div className="flex flex-wrap gap-2">
            <select aria-label="Billing period" className={`${inputClass} !w-auto`} value={interval} onChange={(e) => setIntervalValue(e.target.value)}><option value="month">Monthly</option><option value="year">Yearly (two months free)</option></select>
            <select aria-label="Currency and payment provider" className={`${inputClass} !w-auto`} value={picked.id} onChange={(e) => setChoice(e.target.value)}>
              {options.map((o) => <option key={o.id} value={o.id}>{o.currency} with {o.provider}</option>)}
            </select>
          </div>
        )}
        <ul className="divide-y divide-rule rounded-lg bg-paper">
          {b.plans.map((p) => {
            const price = picked ? p.monthly_prices[picked.currency] : p.monthly_prices.USD;
            return (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
                <div><p className="font-semibold">{p.name}</p><p className="text-sm text-ink-soft">{p.monthly_sends ? `${p.monthly_sends} documents a month` : "Unlimited documents"}</p></div>
                <div className="flex items-center gap-4">
                  <span className="tabular-nums">{price ? `${money(price * (interval === "year" ? 10 : 1), picked?.currency ?? "USD")} per ${interval}` : "No charge"}</span>
                  {!!price && !!picked && <Button variant="primary" busy={busy === p.id} onClick={() => checkout(p.id)}>{b.plan === p.id ? "Extend" : "Choose"} {p.name}</Button>}
                </div>
              </li>
            );
          })}
        </ul>
        <h2 className="font-semibold">Payments</h2>
        {!b.transactions.length ? <Empty title="No payments yet" /> : (
          <ul className="divide-y divide-rule rounded-lg bg-paper text-sm">
            {b.transactions.map((t) => (
              <li key={t.reference} className="flex flex-wrap justify-between gap-2 px-4 py-2.5">
                <span>{formatDate(t.created_at)}, {t.plan}</span><span className="tabular-nums">{money(t.amount_minor, t.currency)}</span><Status value={t.status} />
                <span className="font-mono text-xs text-ink-soft">{t.reference}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
