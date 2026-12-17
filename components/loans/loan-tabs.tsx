"use client";

import type { ReactNode } from "react";
import { LoanCard, type LoanView, type Viewer } from "@/components/loans/loan-card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type LoanTab = {
  value: string;
  label: string;
  loans: LoanView[];
  empty: { title: string; description: ReactNode };
};

export function LoanTabs({ tabs, viewer, today }: { tabs: LoanTab[]; viewer: Viewer; today: string }) {
  return (
    <Tabs defaultValue={tabs[0]?.value}>
      <TabsList className="mb-4">
        {tabs.map((tab) => (
          <TabsTrigger key={tab.value} value={tab.value}>
            {tab.label}
            <span className="ml-1.5 text-xs text-muted-foreground tabular-nums">{tab.loans.length}</span>
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((tab) => (
        <TabsContent key={tab.value} value={tab.value}>
          {tab.loans.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyTitle>{tab.empty.title}</EmptyTitle>
                <EmptyDescription>{tab.empty.description}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2">
              {tab.loans.map((loan) => (
                <li key={loan._id}>
                  <LoanCard loan={loan} viewer={viewer} today={today} />
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      ))}
    </Tabs>
  );
}
