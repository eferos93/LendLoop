"use client";

import { usePaginatedQuery } from "convex/react";
import { EmptyRow, LoadMore, TableShell, TableSkeleton } from "@/components/admin/shared";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/convex/_generated/api";
import { useNow } from "@/hooks/use-today";
import { timeAgo } from "@/lib/dates";

export function AuditTab() {
  const now = useNow();
  const { results, status, loadMore } = usePaginatedQuery(api.admin.auditTrail, {}, { initialNumItems: 25 });
  if (status === "LoadingFirstPage") return <TableSkeleton />;
  return (
    <div className="space-y-4">
      <TableShell>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Actor</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Target</TableHead>
              <TableHead>Detail</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {results.length === 0 ? (
              <EmptyRow colSpan={5}>Nothing recorded yet.</EmptyRow>
            ) : (
              results.map((entry) => (
                <TableRow key={entry._id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {now !== null ? timeAgo(entry._creationTime, now) : ""}
                  </TableCell>
                  <TableCell>{entry.actorLabel}</TableCell>
                  <TableCell>
                    <code className="text-xs">{entry.action}</code>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {entry.targetTable}/{entry.targetId.slice(-6)}
                  </TableCell>
                  <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                    {entry.detail ?? "—"}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableShell>
      <LoadMore status={status} loadMore={loadMore} />
    </div>
  );
}
