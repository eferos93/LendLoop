"use client";

import type { FunctionReturnType } from "convex/server";
import { CircleCheck, Clock } from "lucide-react";
import { useState } from "react";
import { AvailabilityBadge, TrustedLenderBadge } from "@/components/tools/badges";
import { CategoryIcon } from "@/components/tools/category-icon";
import { RequestDialog } from "@/components/tools/request-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import type { api } from "@/convex/_generated/api";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/convex/lib/domain";
import { formatRange } from "@/lib/dates";

export type BrowseTool = FunctionReturnType<typeof api.tools.browse>[number];

export function ToolCard({ tool, today }: { tool: BrowseTool; today: string }) {
  const [open, setOpen] = useState(false);
  const request = tool.myOpenRequest;

  return (
    <Card className="h-full">
      <CardHeader>
        <div className="flex items-start gap-3">
          <CategoryIcon category={tool.category} />
          <div className="min-w-0 space-y-1">
            <CardTitle className="leading-snug">{tool.name}</CardTitle>
            <CardDescription>
              {CATEGORY_LABELS[tool.category]} · {CONDITION_LABELS[tool.condition]}
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        {tool.description ? (
          <p className="line-clamp-3 text-sm text-muted-foreground">{tool.description}</p>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <AvailabilityBadge availability={tool.availability} />
          {tool.isMine ? (
            <Badge variant="secondary">Your listing</Badge>
          ) : (
            <span className="flex items-center gap-2 text-muted-foreground">
              Lent by {tool.owner.firstName}
              {tool.owner.isTrustedLender ? <TrustedLenderBadge /> : null}
            </span>
          )}
        </div>
      </CardContent>
      {!tool.isMine ? (
        <CardFooter>
          {request ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              {request.status === "approved" ? (
                <CircleCheck className="size-4 text-primary" aria-hidden />
              ) : (
                <Clock className="size-4" aria-hidden />
              )}
              {request.status === "approved" ? "Approved" : "Requested"} for{" "}
              {formatRange(request.startDate, request.endDate)}
            </p>
          ) : (
            <Button className="w-full" onClick={() => setOpen(true)}>
              Request to borrow
            </Button>
          )}
        </CardFooter>
      ) : null}
      {open ? <RequestDialog tool={tool} today={today} open={open} onOpenChange={setOpen} /> : null}
    </Card>
  );
}
