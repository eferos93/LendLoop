"use client";

import { useMutation } from "convex/react";
import { addDays, differenceInCalendarDays } from "date-fns";
import { CalendarRange } from "lucide-react";
import { useState } from "react";
import type { DateRange } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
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
import type { Id } from "@/convex/_generated/dataModel";
import { LIMITS } from "@/convex/lib/domain";
import { formatRange, fromIsoDate, toIsoDate } from "@/lib/dates";
import { withToast } from "@/lib/toast";

type Props = {
  tool: {
    _id: Id<"tools">;
    name: string;
    owner: { firstName: string };
    bookedRanges: { startDate: string; endDate: string }[];
  };
  today: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function RequestDialog({ tool, today, open, onOpenChange }: Props) {
  const requestLoan = useMutation(api.loans.request);
  const [range, setRange] = useState<DateRange | undefined>();
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const todayDate = fromIsoDate(today);
  const booked = tool.bookedRanges.map((r) => ({ from: fromIsoDate(r.startDate), to: fromIsoDate(r.endDate) }));
  const days = range?.from && range.to ? differenceInCalendarDays(range.to, range.from) + 1 : 0;
  const tooLong = days > LIMITS.maxLoanDays;

  async function submit() {
    if (!range?.from || !range.to || tooLong) return;
    setSubmitting(true);
    const result = await withToast(
      () =>
        requestLoan({
          toolId: tool._id,
          startDate: toIsoDate(range.from!),
          endDate: toIsoDate(range.to!),
          message: message.trim() || undefined,
        }),
      `Request sent to ${tool.owner.firstName}.`,
    );
    setSubmitting(false);
    if (result.ok) {
      setRange(undefined);
      setMessage("");
      onOpenChange(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Borrow {tool.name}</DialogTitle>
          <DialogDescription>
            Pick the days you need it. {tool.owner.firstName} will be notified by email.
          </DialogDescription>
        </DialogHeader>

        <div className="flex justify-center">
          <Calendar
            mode="range"
            selected={range}
            onSelect={setRange}
            defaultMonth={todayDate}
            startMonth={todayDate}
            endMonth={addDays(todayDate, LIMITS.maxAdvanceDays)}
            disabled={[{ before: todayDate }, { after: addDays(todayDate, LIMITS.maxAdvanceDays) }, ...booked]}
            excludeDisabled
            className="rounded-lg border"
          />
        </div>
        <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
          <CalendarRange className="size-4" aria-hidden />
          {range?.from && range.to ? (
            <span className={tooLong ? "text-destructive" : undefined}>
              {formatRange(toIsoDate(range.from), toIsoDate(range.to))} · {days} day{days === 1 ? "" : "s"}
              {tooLong ? ` (max ${LIMITS.maxLoanDays})` : ""}
            </span>
          ) : (
            "Select a start and end date."
          )}
        </p>

        <Field>
          <FieldLabel htmlFor="request-message">Message (optional)</FieldLabel>
          <Textarea
            id="request-message"
            value={message}
            maxLength={LIMITS.requestMessageMax}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="What's it for? When could you pick it up?"
            rows={3}
          />
          <FieldDescription>
            {message.length}/{LIMITS.requestMessageMax} · Contact details are shared only once the
            request is approved.
          </FieldDescription>
        </Field>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!range?.from || !range.to || tooLong || submitting}>
            {submitting ? "Sending…" : "Send request"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
