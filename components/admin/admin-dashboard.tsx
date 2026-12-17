"use client";

import { Activity, Package, ScrollText, ShieldAlert, Users, ListChecks } from "lucide-react";
import { useCurrentUser } from "@/components/app/current-user";
import { AuditTab } from "@/components/admin/audit-tab";
import { AutomationTab } from "@/components/admin/automation-tab";
import { ListingsTab } from "@/components/admin/listings-tab";
import { LoansTab } from "@/components/admin/loans-tab";
import { UsersTab } from "@/components/admin/users-tab";
import { PageHeader } from "@/components/page-header";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export function AdminDashboard() {
  const me = useCurrentUser();
  if (me.role !== "admin") {
    // Convenience only: every admin query/mutation is role-checked in Convex.
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ShieldAlert />
          </EmptyMedia>
          <EmptyTitle>Admins only</EmptyTitle>
          <EmptyDescription>You don&apos;t have access to this page.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <>
      <PageHeader title="Admin" description="Loans, moderation, trusted lenders and automation health." />
      <Tabs defaultValue="loans">
        <TabsList className="mb-4 flex-wrap">
          <TabsTrigger value="loans">
            <ListChecks data-icon="inline-start" />
            Loans
          </TabsTrigger>
          <TabsTrigger value="listings">
            <Package data-icon="inline-start" />
            Listings
          </TabsTrigger>
          <TabsTrigger value="users">
            <Users data-icon="inline-start" />
            Users
          </TabsTrigger>
          <TabsTrigger value="automation">
            <Activity data-icon="inline-start" />
            Automation
          </TabsTrigger>
          <TabsTrigger value="audit">
            <ScrollText data-icon="inline-start" />
            Audit log
          </TabsTrigger>
        </TabsList>
        <TabsContent value="loans">
          <LoansTab />
        </TabsContent>
        <TabsContent value="listings">
          <ListingsTab />
        </TabsContent>
        <TabsContent value="users">
          <UsersTab />
        </TabsContent>
        <TabsContent value="automation">
          <AutomationTab />
        </TabsContent>
        <TabsContent value="audit">
          <AuditTab />
        </TabsContent>
      </Tabs>
    </>
  );
}
