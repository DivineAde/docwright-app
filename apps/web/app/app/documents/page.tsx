"use client";
import type { DocListItem } from "@docwright/api-client";
import { Alert, Button, Empty, Input, Loading, Tabs, TabsList, TabsTrigger } from "@docwright/ui";
import { FileText, Search } from "lucide-react";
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
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={filters.some(([v]) => v === status) ? status : "__other"} onValueChange={setStatus}>
          <TabsList aria-label="Filter by status">
            {filters.map(([v, l]) => <TabsTrigger key={l} value={v}>{l}</TabsTrigger>)}
            {!filters.some(([v]) => v === status) && <TabsTrigger value="__other">{status.replace(/_/g, " ")}</TabsTrigger>}
          </TabsList>
        </Tabs>
        <div className="relative w-full sm:w-72">
          <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-soft" />
          <Input aria-label="Search by title" placeholder="Search by title" className="pl-10" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {list.error ? <Alert onRetry={() => list.refetch()}>{message(list.error)}</Alert> : list.isPending ? <Loading /> : docs.length ? (
        <>
          <DocumentTable docs={docs} />
          {list.hasNextPage && <Button className="mt-4" busy={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>Load more</Button>}
        </>
      ) : (
        <Empty icon={<FileText />} title={q || status ? "Nothing matches" : "No documents yet"}>{q || status ? "Change the search or the filter." : "Upload a PDF to start."}</Empty>
      )}
    </>
  );
}
