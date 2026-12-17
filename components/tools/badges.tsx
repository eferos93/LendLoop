import { ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { AvailabilityStatus, LoanStatus } from "@/convex/lib/domain";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";

const tone = {
  green: "border-emerald-600/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  amber: "border-amber-600/20 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  red: "border-red-600/20 bg-red-500/10 text-red-700 dark:text-red-300",
  blue: "border-sky-600/20 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  muted: "border-border bg-muted text-muted-foreground",
} as const;

export function AvailabilityBadge({
  availability,
}: {
  availability: { status: AvailabilityStatus; until?: string; nextBookedFrom?: string };
}) {
  if (availability.status === "available") {
    return (
      <Badge variant="outline" className={tone.green}>
        Available
        {availability.nextBookedFrom ? ` · booked from ${formatDate(availability.nextBookedFrom)}` : ""}
      </Badge>
    );
  }
  if (availability.status === "overdue") {
    return (
      <Badge variant="outline" className={tone.red}>
        On loan · overdue
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className={tone.amber}>
      On loan{availability.until ? ` until ${formatDate(availability.until)}` : ""}
    </Badge>
  );
}

const LOAN_STATUS: Record<LoanStatus, { label: string; className: string }> = {
  pending: { label: "Pending", className: tone.blue },
  approved: { label: "Approved", className: tone.green },
  declined: { label: "Declined", className: tone.muted },
  cancelled: { label: "Cancelled", className: tone.muted },
  returned: { label: "Returned", className: tone.muted },
};

export function LoanStatusBadge({ status, isOverdue }: { status: LoanStatus; isOverdue?: boolean }) {
  if (isOverdue) {
    return (
      <Badge variant="outline" className={tone.red}>
        Overdue
      </Badge>
    );
  }
  const { label, className } = LOAN_STATUS[status];
  return (
    <Badge variant="outline" className={className}>
      {label}
    </Badge>
  );
}

export function TrustedLenderBadge({ className }: { className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className={cn("inline-flex items-center gap-1 text-xs font-medium text-primary", className)}
          />
        }
      >
        <ShieldCheck className="size-3.5" aria-hidden />
        Trusted Lender
      </TooltipTrigger>
      <TooltipContent>Verified by a LendLoop admin</TooltipContent>
    </Tooltip>
  );
}
