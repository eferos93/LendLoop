"use client";

import { useMutation, usePaginatedQuery } from "convex/react";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { useCurrentUser } from "@/components/app/current-user";
import { EmptyRow, LoadMore, TableShell, TableSkeleton } from "@/components/admin/shared";
import { TrustedLenderBadge } from "@/components/tools/badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/convex/_generated/api";
import { withToast } from "@/lib/toast";

export function UsersTab() {
  const me = useCurrentUser();
  const { results, status, loadMore } = usePaginatedQuery(api.admin.users, {}, { initialNumItems: 20 });
  const setTrusted = useMutation(api.admin.setTrustedLender);

  if (status === "LoadingFirstPage") return <TableSkeleton />;
  return (
    <div className="space-y-4">
      <TableShell>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Badge</TableHead>
              <TableHead className="text-right">Trusted Lender</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {results.length === 0 ? (
              <EmptyRow colSpan={5}>No users yet.</EmptyRow>
            ) : (
              results.map((user) => (
                <TableRow key={user._id}>
                  <TableCell className="font-medium">
                    {user.name}
                    {user._id === me._id ? <span className="text-muted-foreground"> (you)</span> : null}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{user.email}</TableCell>
                  <TableCell>
                    <Badge variant={user.role === "admin" ? "default" : "secondary"}>{user.role}</Badge>
                  </TableCell>
                  <TableCell>{user.isTrustedLender ? <TrustedLenderBadge /> : "—"}</TableCell>
                  <TableCell className="text-right">
                    {user.isTrustedLender ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          withToast(
                            () => setTrusted({ userId: user._id, trusted: false }),
                            `${user.name} is no longer a Trusted Lender.`,
                          )
                        }
                      >
                        <ShieldOff data-icon="inline-start" />
                        Revoke
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          withToast(
                            () => setTrusted({ userId: user._id, trusted: true }),
                            `${user.name} is now a Trusted Lender.`,
                          )
                        }
                      >
                        <ShieldCheck data-icon="inline-start" />
                        Mark trusted
                      </Button>
                    )}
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
