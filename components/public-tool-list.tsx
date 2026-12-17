"use client";

import { useQuery } from "convex/react";
import { PackageOpen } from "lucide-react";
import { useMemo, useState } from "react";
import { CategoryFilter } from "@/components/tools/category-filter";
import { CategoryIcon } from "@/components/tools/category-icon";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/convex/_generated/api";
import { CATEGORY_LABELS, type ToolCategory } from "@/convex/lib/domain";
import { useToday } from "@/hooks/use-today";

/**
 * Public, read-only list of tools available today. The query returns only
 * name + category (enforced by its return validator in Convex), so there is
 * nothing about owners here to leak.
 */
export function PublicToolList() {
  const today = useToday();
  const tools = useQuery(api.tools.listPublic, today ? { today } : "skip");
  const [category, setCategory] = useState<ToolCategory | null>(null);

  const counts = useMemo(() => {
    const result: Partial<Record<ToolCategory, number>> = {};
    for (const tool of tools ?? []) result[tool.category] = (result[tool.category] ?? 0) + 1;
    return result;
  }, [tools]);
  const visible = (tools ?? []).filter((tool) => category === null || tool.category === category);

  if (tools === undefined) {
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-16 rounded-xl" />
        ))}
      </div>
    );
  }

  if (tools.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <PackageOpen />
          </EmptyMedia>
          <EmptyTitle>Nothing to borrow yet</EmptyTitle>
          <EmptyDescription>Be the first neighbour to list a tool.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="space-y-4">
      <CategoryFilter value={category} onChange={setCategory} counts={counts} total={tools.length} />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((tool, index) => (
          <li
            // Public items deliberately have no id; position + content is a stable enough key.
            key={`${tool.category}-${tool.name}-${index}`}
            className="flex items-center gap-3 rounded-xl border bg-card p-3"
          >
            <CategoryIcon category={tool.category} />
            <div className="min-w-0">
              <p className="truncate font-medium">{tool.name}</p>
              <p className="text-xs text-muted-foreground">{CATEGORY_LABELS[tool.category]}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
