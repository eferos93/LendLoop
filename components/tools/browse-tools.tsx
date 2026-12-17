"use client";

import { useQuery } from "convex/react";
import { PackageOpen, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { CategoryFilter } from "@/components/tools/category-filter";
import { ToolCard } from "@/components/tools/tool-card";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { api } from "@/convex/_generated/api";
import type { ToolCategory } from "@/convex/lib/domain";
import { useToday } from "@/hooks/use-today";

export function BrowseTools() {
  const today = useToday();
  const [category, setCategory] = useState<ToolCategory | null>(null);
  const [search, setSearch] = useState("");
  const tools = useQuery(
    api.tools.browse,
    today ? { today, category: category ?? undefined } : "skip",
  );

  const term = search.trim().toLowerCase();
  const visible = (tools ?? []).filter(
    (tool) =>
      term === "" ||
      tool.name.toLowerCase().includes(term) ||
      tool.description.toLowerCase().includes(term),
  );

  return (
    <>
      <PageHeader
        title="Browse tools"
        description="Everything your neighbours are lending, with live availability."
        actions={
          <Button variant="outline" render={<Link href="/my/listings" />}>
            List a tool
          </Button>
        }
      />
      <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <CategoryFilter value={category} onChange={setCategory} />
        <div className="relative md:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search tools"
            placeholder="Search tools…"
            className="pl-8"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </div>

      {tools === undefined || today === null ? (
        <PageSkeleton />
      ) : visible.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PackageOpen />
            </EmptyMedia>
            <EmptyTitle>No tools found</EmptyTitle>
            <EmptyDescription>
              {term || category ? "Try another search or category." : "Nobody has listed a tool yet."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button render={<Link href="/my/listings" />}>List the first one</Button>
          </EmptyContent>
        </Empty>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((tool) => (
            <li key={tool._id}>
              <ToolCard tool={tool} today={today} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
