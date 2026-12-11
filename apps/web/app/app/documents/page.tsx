"use client";
import type { DocListItem } from "@docwright/api-client";
import { Alert, Button, Empty, inputClass, Loading } from "@docwright/ui";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { DocumentTable } from "@/components/document-table";
import { can, PageHeader, useSession } from "@/components/shell";
import { Upload } from "@/components/upload";
import { api, message } from "@/lib/api";

const filters = [["", "All"], ["draft,upload_pending,processing,ready,failed", "Not sent"], ["sent,partially_signed", "Waiting"], ["completed", "Completed"], ["declined,voided,expired", "Closed"], ["archived", "Archived"]];

export default function Documents() {
  const { org } = useSession();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  useEffect(() => setStatus(new URLSearchParams(location.search).get("status") ?? ""), []);
  const list = useInfiniteQuery({
    queryKey: ["documents", q, status],
    initialPageParam: "",
    queryFn: ({ pageParam }) => api<{ data: DocListItem[]; next_cursor: string }>("GET", `/documents?${new URLSearchParams({ q, status, cursor: pageParam })}`),
    getNextPageParam: (p) => p.next_cursor || undefined,
  });
  const docs = list.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <>
      <PageHeader title="Documents" />
      {can(org.role, "owner admin manager member") && <Upload onUploaded={() => list.refetch()} />}
      <div className="mb-4 flex flex-wrap gap-3">
        <input aria-label="Search by title" placeholder="Search by title" className={`${inputClass} max-w-xs`} value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Filter by status" className={`${inputClass} !w-auto`} value={status} onChange={(e) => setStatus(e.target.value)}>
          {filters.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          {status && !filters.some(([v]) => v === status) && <option value={status}>{status.replace(/_/g, " ")}</option>}
        </select>
      </div>
      {list.error ? <Alert onRetry={() => list.refetch()}>{message(list.error)}</Alert> : list.isPending ? <Loading /> : docs.length ? (
        <>
          <DocumentTable docs={docs} />
          {list.hasNextPage && <Button className="mt-4" busy={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>Load more</Button>}
        </>
      ) : (
        <Empty title={q || status ? "Nothing matches" : "No documents yet"}>{q || status ? "Change the search or the filter." : "Upload a PDF to start."}</Empty>
      )}
    </>
  );
}
