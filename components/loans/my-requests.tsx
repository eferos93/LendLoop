"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { LoanTabs } from "@/components/loans/loan-tabs";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { Button } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";
import { useToday } from "@/hooks/use-today";

export function MyRequests() {
  const today = useToday();
  const loans = useQuery(api.loans.myRequests, today ? { today } : "skip");

  return (
    <>
      <PageHeader
        title="My requests"
        description="Things you're borrowing or have asked to borrow."
        actions={
          <Button variant="outline" render={<Link href="/tools" />}>
            Find a tool
          </Button>
        }
      />
      {loans === undefined || today === null ? (
        <PageSkeleton cards={4} />
      ) : (
        <LoanTabs
          viewer="borrower"
          today={today}
          tabs={[
            {
              value: "active",
              label: "Borrowing",
              // Overdue first, then by start date.
              loans: loans
                .filter((loan) => loan.status === "approved")
                .sort((a, b) => Number(b.isOverdue) - Number(a.isOverdue) || a.startDate.localeCompare(b.startDate)),
              empty: { title: "Nothing borrowed right now", description: "Approved loans show up here." },
            },
            {
              value: "pending",
              label: "Pending",
              loans: loans.filter((loan) => loan.status === "pending"),
              empty: {
                title: "No pending requests",
                description: "Browse the board and request a tool you need.",
              },
            },
            {
              value: "history",
              label: "History",
              loans: loans.filter((loan) => ["declined", "cancelled", "returned"].includes(loan.status)),
              empty: { title: "No history yet", description: "Returned, declined and cancelled requests." },
            },
          ]}
        />
      )}
    </>
  );
}
