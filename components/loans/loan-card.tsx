"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { CalendarDays, Check, Mail, Undo2, X } from "lucide-react";
import { useState } from "react";
import { ActivityList } from "@/components/loans/activity-list";
import { LoanStatusBadge, TrustedLenderBadge } from "@/components/tools/badges";
import { CategoryIcon } from "@/components/tools/category-icon";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/convex/_generated/api";
import { LIMITS } from "@/convex/lib/domain";
import { daysUntil, formatRange } from "@/lib/dates";
import { withToast } from "@/lib/toast";

export type LoanView = FunctionReturnType<typeof api.loans.myRequests>[number];
export type Viewer = "owner" | "borrower";

function timingNote(loan: LoanView, today: string): string | null {
  if (loan.status !== "approved") return null;
  if (loan.isOverdue) {
    const days = -daysUntil(loan.endDate, today);
    return `Was due back ${days} day${days === 1 ? "" : "s"} ago`;
  }
  const untilStart = daysUntil(loan.startDate, today);
  if (untilStart > 0) return `Starts in ${untilStart} day${untilStart === 1 ? "" : "s"}`;
  const untilEnd = daysUntil(loan.endDate, today);
  return untilEnd === 0 ? "Due back today" : `Due back in ${untilEnd} day${untilEnd === 1 ? "" : "s"}`;
}

export function LoanCard({ loan, viewer, today }: { loan: LoanView; viewer: Viewer; today: string }) {
  const note = timingNote(loan, today);
  const who = viewer === "owner" ? "Requested by" : "Lent by";
  return (
    <Card className={loan.isOverdue ? "ring-1 ring-red-500/40" : undefined}>
      <CardHeader>
        <div className="flex items-start gap-3">
          <CategoryIcon category={loan.tool.category} />
          <div className="min-w-0 space-y-1">
            <CardTitle className="leading-snug">{loan.tool.name}</CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                {who} {loan.counterpart.firstName}
              </span>
              {loan.counterpart.isTrustedLender && viewer === "borrower" ? <TrustedLenderBadge /> : null}
            </CardDescription>
          </div>
        </div>
        <CardAction>
          <LoanStatusBadge status={loan.status} isOverdue={loan.isOverdue} />
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="flex items-center gap-2">
          <CalendarDays className="size-4 text-muted-foreground" aria-hidden />
          {formatRange(loan.startDate, loan.endDate)}
          {note ? (
            <span className={loan.isOverdue ? "font-medium text-destructive" : "text-muted-foreground"}>
              · {note}
            </span>
          ) : null}
        </p>
        {loan.message ? (
          <p className="rounded-lg bg-muted px-3 py-2 text-muted-foreground">“{loan.message}”</p>
        ) : null}
        {loan.declineReason ? (
          <p className="text-muted-foreground">Reason: {loan.declineReason}</p>
        ) : null}
        {loan.counterpart.email ? (
          <p className="flex items-center gap-2">
            <Mail className="size-4 text-muted-foreground" aria-hidden />
            <a className="underline-offset-4 hover:underline" href={`mailto:${loan.counterpart.email}`}>
              {loan.counterpart.email}
            </a>
          </p>
        ) : null}
        {loan.tool.status !== "active" ? (
          <p className="text-xs text-muted-foreground">This listing is no longer on the board.</p>
        ) : null}
        <ActivityList activity={loan.activity} />
      </CardContent>
      <LoanActions loan={loan} viewer={viewer} today={today} />
    </Card>
  );
}

function LoanActions({ loan, viewer, today }: { loan: LoanView; viewer: Viewer; today: string }) {
  const approve = useMutation(api.loans.approve);
  const markReturned = useMutation(api.loans.markReturned);
  const cancel = useMutation(api.loans.cancel);
  const [declining, setDeclining] = useState(false);

  if (viewer === "owner" && loan.status === "pending") {
    return (
      <CardFooter className="justify-end gap-2">
        <Button variant="outline" size="sm" onClick={() => setDeclining(true)}>
          <X data-icon="inline-start" />
          Decline
        </Button>
        <Button
          size="sm"
          onClick={() => withToast(() => approve({ loanId: loan._id }), "Approved. The borrower has been notified.")}
        >
          <Check data-icon="inline-start" />
          Approve
        </Button>
        <DeclineDialog loan={loan} open={declining} onOpenChange={setDeclining} />
      </CardFooter>
    );
  }
  if (viewer === "owner" && loan.status === "approved") {
    return (
      <CardFooter className="justify-end">
        <ConfirmButton
          label="Mark returned"
          icon={<Undo2 data-icon="inline-start" />}
          title={`Has ${loan.counterpart.firstName} returned the ${loan.tool.name}?`}
          description="This closes the loan and stops overdue reminders."
          confirmLabel="Yes, it's back"
          onConfirm={() => withToast(() => markReturned({ loanId: loan._id }), "Marked as returned.")}
        />
      </CardFooter>
    );
  }
  const borrowerCanCancel =
    viewer === "borrower" &&
    (loan.status === "pending" || (loan.status === "approved" && loan.startDate > today));
  if (borrowerCanCancel) {
    return (
      <CardFooter className="justify-end">
        <ConfirmButton
          label={loan.status === "pending" ? "Cancel request" : "Cancel booking"}
          variant="ghost"
          title="Cancel this request?"
          description={`${loan.counterpart.firstName} will be notified by email.`}
          confirmLabel="Cancel request"
          destructive
          onConfirm={() => withToast(() => cancel({ loanId: loan._id }), "Request cancelled.")}
        />
      </CardFooter>
    );
  }
  return null;
}

function ConfirmButton(props: {
  label: string;
  icon?: React.ReactNode;
  variant?: "outline" | "ghost" | "default";
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button size="sm" variant={props.variant ?? "outline"} />}>
        {props.icon}
        {props.label}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{props.title}</AlertDialogTitle>
          <AlertDialogDescription>{props.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Back</AlertDialogCancel>
          <AlertDialogAction variant={props.destructive ? "destructive" : "default"} onClick={props.onConfirm}>
            {props.confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DeclineDialog({
  loan,
  open,
  onOpenChange,
}: {
  loan: LoanView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const decline = useMutation(api.loans.decline);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    const result = await withToast(
      () => decline({ loanId: loan._id, reason: reason.trim() || undefined }),
      "Request declined.",
    );
    setBusy(false);
    if (result.ok) onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Decline {loan.counterpart.firstName}&apos;s request?</DialogTitle>
          <DialogDescription>They&apos;ll get an email. Adding a reason is optional but kind.</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor={`decline-${loan._id}`}>Reason (optional)</FieldLabel>
          <Textarea
            id={`decline-${loan._id}`}
            value={reason}
            maxLength={LIMITS.declineReasonMax}
            onChange={(event) => setReason(event.target.value)}
            placeholder="e.g. I need it myself that weekend."
            rows={3}
          />
          <FieldDescription>
            {reason.length}/{LIMITS.declineReasonMax}
          </FieldDescription>
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Back
          </Button>
          <Button variant="destructive" onClick={submit} disabled={busy}>
            {busy ? "Declining…" : "Decline request"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
