"use client";
import type { DocListItem } from "@docwright/api-client";
import { Alert, Empty, Loading } from "@docwright/ui";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { DocumentTable } from "@/components/document-table";
import { can, PageHeader, useSession } from "@/components/shell";
import { Upload } from "@/components/upload";
import { api, message } from "@/lib/api";

interface Stats { by_status: Record<string, number>; expiring_soon: number; average_completion_seconds: number | null }

function duration(s: number | null) {
  if (s === null) return "No data yet";
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min`;
  return s < 172800 ? `${Math.round(s / 3600)} hours` : `${Math.round(s / 86400)} days`;
}

export default function Overview() {
  const { org } = useSession();
  const readable = can(org.role, "owner admin manager member viewer");
  const stats = useQuery({ queryKey: ["stats"], enabled: readable, queryFn: () => api<Stats>("GET", "/documents/stats") });
  const recent = useQuery({ queryKey: ["documents", "recent"], enabled: readable, queryFn: () => api<{ data: DocListItem[] }>("GET", "/documents") });
  if (!readable) return <><PageHeader title="Overview" /><Empty title="Your role manages billing">Open Billing to see the plan and payments.</Empty></>;
  const n = (...k: string[]) => k.reduce((t, s) => t + (stats.data?.by_status[s] ?? 0), 0);
  const rows: [string, string | number, string?][] = [
    ["Waiting for signatures", n("sent", "partially_signed"), "sent,partially_signed"],
    ["Ready to send", n("ready"), "ready"],
    ["Completed", n("completed"), "completed"],
    ["Declined", n("declined"), "declined"],
    ["Expiring within 7 days", stats.data?.expiring_soon ?? 0],
    ["Average time to complete", duration(stats.data?.average_completion_seconds ?? null)],
  ];
  return (
    <>
      <PageHeader title="Overview" />
      {can(org.role, "owner admin manager member") && <Upload onUploaded={() => recent.refetch()} />}
      {stats.error ? <Alert onRetry={() => stats.refetch()}>{message(stats.error)}</Alert> : stats.isPending ? <Loading /> : (
        <dl className="mb-8 grid gap-x-10 rounded-lg bg-paper px-5 py-2 sm:grid-cols-2">
          {rows.map(([label, value, status]) => (
            <div key={label} className="flex items-baseline justify-between border-b border-rule py-3 last:border-0">
              <dt className="text-sm text-ink-soft">{status ? <Link className="hover:text-ink hover:underline" href={`/app/documents?status=${status}`}>{label}</Link> : label}</dt>
              <dd className="text-lg font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <h2 className="mb-3 text-base font-semibold">Recent documents</h2>
      {recent.error ? <Alert onRetry={() => recent.refetch()}>{message(recent.error)}</Alert> : recent.isPending ? <Loading /> : recent.data.data.length ? (
        <DocumentTable docs={recent.data.data.slice(0, 8)} />
      ) : (
        <Empty title="No documents yet">Upload a PDF, add who needs to sign, and send it.</Empty>
      )}
    </>
  );
}
