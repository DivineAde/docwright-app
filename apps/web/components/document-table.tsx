import type { DocListItem } from "@docwright/api-client";
import { Status } from "@docwright/ui";
import Link from "next/link";
import { formatDate } from "@/lib/api";

export function DocumentTable({ docs }: { docs: DocListItem[] }) {
  return (
    <div className="overflow-x-auto rounded-lg bg-paper">
      <table className="w-full min-w-[36rem] text-left text-sm">
        <thead className="border-b border-rule text-ink-soft">
          <tr>{["Document", "Status", "Recipients", "Last activity"].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-rule">
          {docs.map((d) => {
            const people = d.recipients.filter((r) => r.role !== "cc");
            const done = people.filter((r) => r.status === "completed").length;
            return (
              <tr key={d.id} className="hover:bg-desk/60">
                <td className="px-4 py-3">
                  <Link className="font-medium hover:underline" href={`/app/documents/${d.id}`}>{d.title}</Link>
                  {d.folder && <span className="ml-2 text-xs text-ink-soft">in {d.folder}</span>}
                </td>
                <td className="px-4 py-3"><Status value={d.status} /></td>
                <td className="px-4 py-3 text-ink-soft">{people.length ? `${done} of ${people.length} signed` : "None yet"}</td>
                <td className="px-4 py-3 text-ink-soft">{formatDate(d.updated_at)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
