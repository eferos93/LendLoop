"use client";

import { useQuery } from "convex/react";
import { LoanTabs } from "@/components/loans/loan-tabs";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { api } from "@/convex/_generated/api";
import { useToday } from "@/hooks/use-today";

export function IncomingRequests() {
  const today = useToday();
  const loans = useQuery(api.loans.incoming, today ? { today } : "skip");

  return (
    <>
      <PageHeader
        title="Incoming requests"
        description="Requests to borrow your tools. Approving one declines overlapping requests automatically."
      />
      {loans === undefined || today === null ? (
        <PageSkeleton cards={4} />
      ) : (
        <LoanTabs
          viewer="owner"
          today={today}
          tabs={[
            {
              value: "pending",
              label: "To review",
              loans: loans
                .filter((loan) => loan.status === "pending")
                .sort((a, b) => a.startDate.localeCompare(b.startDate)),
              empty: { title: "You're all caught up", description: "New requests appear here instantly." },
            },
            {
              value: "active",
              label: "Lent out",
              loans: loans
                .filter((loan) => loan.status === "approved")
                .sort((a, b) => Number(b.isOverdue) - Number(a.isOverdue) || a.endDate.localeCompare(b.endDate)),
              empty: {
                title: "Nothing lent out",
                description: "Approved loans appear here until you mark them returned.",
              },
            },
            {
              value: "history",
              label: "History",
              loans: loans.filter((loan) => ["declined", "cancelled", "returned"].includes(loan.status)),
              empty: { title: "No history yet", description: "Finished and declined requests." },
            },
          ]}
        />
      )}
    </>
  );
}
