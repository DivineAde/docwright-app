"use client";
import type { DocListItem } from "@docwright/api-client";
import { Alert, Empty, Loading } from "@docwright/ui";
import { useQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";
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
  const tiles: { label: string; value: string | number; status?: string; tone: string }[] = [
    { label: "Waiting for signatures", value: n("sent", "partially_signed"), status: "sent,partially_signed", tone: "bg-primary text-primary-foreground" },
    { label: "Completed", value: n("completed"), status: "completed", tone: "bg-seal-soft text-seal" },
    { label: "Ready to send", value: n("ready"), status: "ready", tone: "bg-surface text-ink border border-line" },
    { label: "Declined", value: n("declined"), status: "declined", tone: "bg-surface text-ink border border-line" },
    { label: "Expiring within 7 days", value: stats.data?.expiring_soon ?? 0, tone: "bg-amber-soft text-ink" },
    { label: "Average time to complete", value: duration(stats.data?.average_completion_seconds ?? null), tone: "bg-surface text-ink border border-line" },
  ];
  return (
    <>
      <PageHeader title="Overview" subtitle={`What is happening in ${org.name}.`} />
      {can(org.role, "owner admin manager member") && <Upload onUploaded={() => recent.refetch()} />}
      {stats.error ? <Alert onRetry={() => stats.refetch()}>{message(stats.error)}</Alert> : stats.isPending ? <Loading /> : (
        <dl className="mb-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tiles.map((t) => {
            const body = (<><dd className="display text-5xl font-semibold tabular-nums">{t.value}</dd><dt className="mt-2 text-sm opacity-80">{t.label}</dt></>);
            const cls = `block rounded-3xl p-6 transition-transform ${t.tone}`;
            return t.status
              ? <Link key={t.label} href={`/app/documents?status=${t.status}`} className={`${cls} hover:-translate-y-0.5`}>{body}</Link>
              : <div key={t.label} className={cls}>{body}</div>;
          })}
        </dl>
      )}
      <h2 className="display mb-4 text-xl font-semibold">Recent documents</h2>
      {recent.error ? <Alert onRetry={() => recent.refetch()}>{message(recent.error)}</Alert> : recent.isPending ? <Loading /> : recent.data.data.length ? (
        <DocumentTable docs={recent.data.data.slice(0, 8)} />
      ) : (
        <Empty icon={<FileText />} title="No documents yet">Upload a PDF above, add who needs to sign, and send it.</Empty>
      )}
    </>
  );
}
