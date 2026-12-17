"use client";

import { BellRing, Mail, MailCheck, MailX } from "lucide-react";
import type { LoanView } from "@/components/loans/loan-card";
import { useNow } from "@/hooks/use-today";
import { timeAgo } from "@/lib/dates";
import { cn } from "@/lib/utils";

type Activity = LoanView["activity"][number];

const NOTIFICATION_LABELS: Record<string, string> = {
  "request.created": "New-request email",
  "request.approved": "Approval email",
  "request.declined": "Decline email",
  "request.cancelled": "Cancellation email",
  "loan.returned": "Return confirmation",
};

function describe(event: Activity): { icon: typeof Mail; text: string; tone: string } {
  if (event.kind === "reminder") {
    return event.status === "failed"
      ? { icon: MailX, text: "Overdue reminder failed", tone: "text-destructive" }
      : { icon: BellRing, text: "Overdue reminder sent", tone: "text-amber-600 dark:text-amber-400" };
  }
  const label = NOTIFICATION_LABELS[event.type] ?? "Email";
  switch (event.status) {
    case "sent":
      return { icon: MailCheck, text: `${label} sent`, tone: "text-primary" };
    case "failed":
      return { icon: MailX, text: `${label} failed`, tone: "text-destructive" };
    default:
      return { icon: Mail, text: `${label} sending…`, tone: "text-muted-foreground" };
  }
}

/** Automation activity for a loan: notifications and reminders, newest first. */
export function ActivityList({ activity }: { activity: Activity[] }) {
  const now = useNow();
  if (activity.length === 0) return null;
  return (
    <ul className="space-y-1.5 border-t pt-3" aria-label="Automation activity">
      {activity.map((event) => {
        const { icon: Icon, text, tone } = describe(event);
        return (
          <li key={event._id} className="flex items-center gap-2 text-xs text-muted-foreground">
            <Icon className={cn("size-3.5 shrink-0", tone)} aria-hidden />
            <span className="text-foreground/80">{text}</span>
            {now !== null ? <span>· {timeAgo(event.updatedAt, now)}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}
