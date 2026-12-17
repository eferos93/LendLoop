"use client";

import { usePaginatedQuery } from "convex/react";
import { useState } from "react";
import { EmptyRow, LoadMore, TableShell, TableSkeleton } from "@/components/admin/shared";
import { LoanStatusBadge } from "@/components/tools/badges";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/convex/_generated/api";
import { LOAN_STATUSES, type LoanStatus } from "@/convex/lib/domain";
import { useNow, useToday } from "@/hooks/use-today";
import { formatRange, timeAgo } from "@/lib/dates";

export function LoansTab() {
  const today = useToday();
  const now = useNow();
  const [status, setStatus] = useState<LoanStatus | "all">("all");
  const { results, status: pageStatus, loadMore } = usePaginatedQuery(
    api.admin.loans,
    today ? { today, status: status === "all" ? undefined : status } : "skip",
    { initialNumItems: 20 },
  );

  return (
    <div className="space-y-4">
      <NativeSelect
        aria-label="Filter loans by status"
        className="w-48"
        value={status}
        onChange={(event) => setStatus(event.target.value as LoanStatus | "all")}
      >
        <NativeSelectOption value="all">All statuses</NativeSelectOption>
        {LOAN_STATUSES.map((value) => (
          <NativeSelectOption key={value} value={value}>
            {value[0].toUpperCase() + value.slice(1)}
          </NativeSelectOption>
        ))}
      </NativeSelect>

      {pageStatus === "LoadingFirstPage" ? (
        <TableSkeleton />
      ) : (
        <TableShell>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tool</TableHead>
                <TableHead>Borrower</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead>Dates</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last automation</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {results.length === 0 ? (
                <EmptyRow colSpan={6}>No loans match this filter.</EmptyRow>
              ) : (
                results.map((loan) => (
                  <TableRow key={loan._id}>
                    <TableCell className="font-medium">{loan.toolName}</TableCell>
                    <TableCell>
                      <div>{loan.borrower?.name ?? "—"}</div>
                      <div className="text-xs text-muted-foreground">{loan.borrower?.email}</div>
                    </TableCell>
                    <TableCell>
                      <div>{loan.owner?.name ?? "—"}</div>
                      <div className="text-xs text-muted-foreground">{loan.owner?.email}</div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{formatRange(loan.startDate, loan.endDate)}</TableCell>
                    <TableCell>
                      <LoanStatusBadge status={loan.status} isOverdue={loan.isOverdue} />
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {loan.lastAutomation ? (
                        <>
                          {loan.lastAutomation.kind === "reminder" ? "Reminder" : "Email"}{" "}
                          {loan.lastAutomation.status}
                          {now !== null ? ` · ${timeAgo(loan.lastAutomation.updatedAt, now)}` : ""}
                        </>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableShell>
      )}
      <LoadMore status={pageStatus} loadMore={loadMore} />
    </div>
  );
}
