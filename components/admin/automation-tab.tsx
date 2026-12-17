"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ExternalLink } from "lucide-react";
import { EmptyRow, TableShell, TableSkeleton } from "@/components/admin/shared";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/convex/_generated/api";
import { useNow } from "@/hooks/use-today";
import { timeAgo } from "@/lib/dates";

type Overview = FunctionReturnType<typeof api.admin.automationOverview>;
type EventSummary = Overview["recentEvents"][number];

/** An event n8n accepted but never confirmed within 15 minutes needs a look. */
const UNCONFIRMED_AFTER_MS = 15 * 60 * 1000;

function StatusBadge({ event, now }: { event: EventSummary; now: number | null }) {
  if (event.status === "failed") return <Badge variant="destructive">failed</Badge>;
  if (event.status === "sent") return <Badge variant="secondary">sent</Badge>;
  const stale = now !== null && now - event.updatedAt > UNCONFIRMED_AFTER_MS;
  return <Badge variant="outline">{stale ? `${event.status} · unconfirmed` : event.status}</Badge>;
}

function label(event: EventSummary): string {
  if (event.kind === "failure") return event.workflowName ?? "Workflow error";
  if (event.kind === "reminder") return "Overdue reminder";
  return event.type.replace(".", " · ");
}

export function AutomationTab() {
  const overview = useQuery(api.admin.automationOverview, {});
  const now = useNow();
  if (overview === undefined) return <TableSkeleton />;
  const cap = (n: number) => (n >= overview.countCap ? `${overview.countCap}+` : String(n));

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat title="Queued" value={cap(overview.counts.queued)} hint="Waiting to be delivered to n8n" />
        <Stat title="Awaiting confirmation" value={cap(overview.counts.dispatched)} hint="Accepted by n8n, email pending" />
        <Stat
          title="Failed"
          value={cap(overview.counts.failed)}
          hint="Retries exhausted or reported by the error workflow"
          alert={overview.counts.failed > 0}
        />
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-medium">Recent failures</h2>
        <EventTable events={overview.recentFailures} now={now} showError empty="No failures. Everything is flowing." />
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-medium">Recent activity</h2>
        <EventTable events={overview.recentEvents} now={now} empty="No automation activity yet." />
      </section>
    </div>
  );
}

function Stat({ title, value, hint, alert }: { title: string; value: string; hint: string; alert?: boolean }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{title}</CardDescription>
        <CardTitle className={alert ? "text-2xl text-destructive" : "text-2xl"}>{value}</CardTitle>
      </CardHeader>
      <CardContent className="text-xs text-muted-foreground">{hint}</CardContent>
    </Card>
  );
}

function EventTable({
  events,
  now,
  showError,
  empty,
}: {
  events: EventSummary[];
  now: number | null;
  showError?: boolean;
  empty: string;
}) {
  if (events === undefined) return <TableSkeleton />;
  return (
    <TableShell>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>When</TableHead>
            <TableHead>Event</TableHead>
            <TableHead>Tool</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Attempts</TableHead>
            {showError ? <TableHead>Error</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {events.length === 0 ? (
            <EmptyRow colSpan={showError ? 6 : 5}>{empty}</EmptyRow>
          ) : (
            events.map((event) => (
              <TableRow key={event._id}>
                <TableCell className="whitespace-nowrap text-muted-foreground">
                  {now !== null ? timeAgo(event.updatedAt, now) : ""}
                </TableCell>
                <TableCell className="font-medium">{label(event)}</TableCell>
                <TableCell>{event.toolName ?? "—"}</TableCell>
                <TableCell>
                  <StatusBadge event={event} now={now} />
                </TableCell>
                <TableCell className="tabular-nums">{event.attempts}</TableCell>
                {showError ? (
                  <TableCell className="max-w-md text-xs text-muted-foreground">
                    <div className="line-clamp-2">{event.lastError ?? "—"}</div>
                    {event.detail ? <div>{event.detail}</div> : null}
                    {event.n8nExecutionUrl ? (
                      <a
                        href={event.n8nExecutionUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                      >
                        Open execution <ExternalLink className="size-3" aria-hidden />
                      </a>
                    ) : null}
                  </TableCell>
                ) : null}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </TableShell>
  );
}
