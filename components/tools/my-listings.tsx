"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Inbox, PackageOpen, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { AvailabilityBadge } from "@/components/tools/badges";
import { CategoryIcon } from "@/components/tools/category-icon";
import { ToolFormDialog } from "@/components/tools/tool-form-dialog";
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
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { api } from "@/convex/_generated/api";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/convex/lib/domain";
import { useToday } from "@/hooks/use-today";
import { withToast } from "@/lib/toast";

type MyTool = FunctionReturnType<typeof api.tools.mine>[number];

export function MyListings() {
  const today = useToday();
  const tools = useQuery(api.tools.mine, today ? { today } : "skip");
  const [creating, setCreating] = useState(false);

  const newButton = (
    <Button onClick={() => setCreating(true)}>
      <Plus data-icon="inline-start" />
      List a tool
    </Button>
  );

  return (
    <>
      <PageHeader
        title="My listings"
        description="Tools you're lending to the neighbourhood."
        actions={newButton}
      />
      {tools === undefined ? (
        <PageSkeleton cards={3} />
      ) : tools.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PackageOpen />
            </EmptyMedia>
            <EmptyTitle>You haven&apos;t listed anything yet</EmptyTitle>
            <EmptyDescription>
              That ladder in the garage could save a neighbour a trip to the store.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>{newButton}</EmptyContent>
        </Empty>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => (
            <li key={tool._id}>
              <ListingCard tool={tool} />
            </li>
          ))}
        </ul>
      )}
      <ToolFormDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}

function ListingCard({ tool }: { tool: MyTool }) {
  const [editing, setEditing] = useState(false);
  const removeTool = useMutation(api.tools.remove);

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
        <CardAction>
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${tool.name}`} onClick={() => setEditing(true)}>
            <Pencil />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        {tool.description ? (
          <p className="line-clamp-3 text-sm text-muted-foreground">{tool.description}</p>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center gap-2">
          <AvailabilityBadge availability={tool.availability} />
          {tool.pendingRequests > 0 ? (
            <Button variant="link" size="sm" className="h-auto px-0" render={<Link href="/incoming" />}>
              <Inbox data-icon="inline-start" />
              {tool.pendingRequests} pending request{tool.pendingRequests === 1 ? "" : "s"}
            </Button>
          ) : null}
        </div>
      </CardContent>
      <CardFooter className="justify-end">
        <AlertDialog>
          <AlertDialogTrigger render={<Button variant="ghost" size="sm" className="text-destructive" />}>
            <Trash2 data-icon="inline-start" />
            Delete
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete “{tool.name}”?</AlertDialogTitle>
              <AlertDialogDescription>
                It disappears from the board and pending requests are declined (borrowers get an
                email). Tools that are lent out must be marked returned first.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => withToast(() => removeTool({ toolId: tool._id }), "Listing deleted.")}
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardFooter>
      {editing ? <ToolFormDialog open={editing} onOpenChange={setEditing} tool={tool} /> : null}
    </Card>
  );
}
