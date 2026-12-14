import type { DocListItem } from "@docwright/api-client";
import { Avatar, Progress, Status } from "@docwright/ui";
import { ChevronRight, FileText } from "lucide-react";
import Link from "next/link";
import { formatDate } from "@/lib/api";

export function DocumentTable({ docs }: { docs: DocListItem[] }) {
  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-surface shadow-lift">
      <div aria-hidden className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)_1.5rem] gap-4 border-b border-line bg-canvas/60 px-6 py-3 text-xs font-medium text-ink-soft sm:grid">
        <span>Document</span><span>Status</span><span>Signed</span><span>Last activity</span><span />
      </div>
      <ul className="divide-y divide-line">
        {docs.map((d) => {
          const people = d.recipients.filter((r) => r.role !== "cc");
          const done = people.filter((r) => r.status === "completed").length;
          return (
            <li key={d.id}>
              <Link href={`/app/documents/${d.id}`} className="group grid items-center gap-x-4 gap-y-2 px-5 py-4 transition-colors hover:bg-canvas/70 sm:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)_1.5rem] sm:px-6">
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-leaf"><FileText className="size-[18px]" /></span>
                  <span className="min-w-0"><span className="block truncate font-medium">{d.title}</span>{d.folder && <span className="block truncate text-xs text-ink-soft">in {d.folder}</span>}</span>
                </span>
                <span><Status value={d.status} /></span>
                <span className="flex items-center gap-3 text-sm text-ink-soft">
                  {people.length ? (<>
                    <span className="flex -space-x-2">{people.slice(0, 3).map((r) => <Avatar key={r.id} name={r.name || r.email} className="size-7 ring-2 ring-surface" />)}</span>
                    <span className="min-w-0"><span className="block whitespace-nowrap">{done} of {people.length} signed</span><Progress value={(done / people.length) * 100} className="mt-1 h-1 w-20" /></span>
                  </>) : "No recipients yet"}
                </span>
                <span className="text-sm text-ink-soft">{formatDate(d.updated_at)}</span>
                <ChevronRight aria-hidden className="hidden size-4 text-ink-soft transition-transform group-hover:translate-x-0.5 sm:block" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
