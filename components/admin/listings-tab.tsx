"use client";

import { useMutation, usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Ban } from "lucide-react";
import { useState } from "react";
import { EmptyRow, LoadMore, TableShell, TableSkeleton } from "@/components/admin/shared";
import { TrustedLenderBadge } from "@/components/tools/badges";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/convex/_generated/api";
import { CATEGORY_LABELS, LIMITS } from "@/convex/lib/domain";
import { withToast } from "@/lib/toast";

type Listing = FunctionReturnType<typeof api.admin.listings>["page"][number];

export function ListingsTab() {
  const { results, status, loadMore } = usePaginatedQuery(api.admin.listings, {}, { initialNumItems: 20 });
  const [removing, setRemoving] = useState<Listing | null>(null);

  if (status === "LoadingFirstPage") return <TableSkeleton />;
  return (
    <div className="space-y-4">
      <TableShell>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tool</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Owner</TableHead>
              <TableHead className="text-right">Moderation</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {results.length === 0 ? (
              <EmptyRow colSpan={4}>No active listings.</EmptyRow>
            ) : (
              results.map((tool) => (
                <TableRow key={tool._id}>
                  <TableCell className="font-medium">{tool.name}</TableCell>
                  <TableCell>{CATEGORY_LABELS[tool.category]}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      {tool.owner?.name ?? "—"}
                      {tool.owner?.isTrustedLender ? <TrustedLenderBadge /> : null}
                    </div>
                    <div className="text-xs text-muted-foreground">{tool.owner?.email}</div>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setRemoving(tool)}>
                      <Ban data-icon="inline-start" />
                      Remove
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableShell>
      <LoadMore status={status} loadMore={loadMore} />
      {removing ? <RemoveDialog listing={removing} onClose={() => setRemoving(null)} /> : null}
    </div>
  );
}

function RemoveDialog({ listing, onClose }: { listing: Listing; onClose: () => void }) {
  const removeListing = useMutation(api.admin.removeListing);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    const result = await withToast(
      () => removeListing({ toolId: listing._id, reason }),
      `“${listing.name}” removed.`,
    );
    setBusy(false);
    if (result.ok) onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove “{listing.name}”?</DialogTitle>
          <DialogDescription>
            The listing is hidden for everyone and its pending requests are declined. Active loans
            continue until returned. The action is recorded in the audit log.
          </DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="removal-reason">Reason</FieldLabel>
          <Textarea
            id="removal-reason"
            value={reason}
            maxLength={LIMITS.removalReasonMax}
            onChange={(event) => setReason(event.target.value)}
            placeholder="e.g. Prohibited item"
            rows={3}
          />
          <FieldDescription>Required. Stored in the audit log, not shown to the owner.</FieldDescription>
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={busy || reason.trim().length < 3} onClick={submit}>
            Remove listing
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
