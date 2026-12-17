"use client";

import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CATEGORY_LABELS, TOOL_CATEGORIES, type ToolCategory } from "@/convex/lib/domain";

/** Category chips on wide screens, a native select on small ones. */
export function CategoryFilter({
  value,
  onChange,
  counts,
  total,
}: {
  value: ToolCategory | null;
  onChange: (value: ToolCategory | null) => void;
  counts?: Partial<Record<ToolCategory, number>>;
  total?: number;
}) {
  const label = (text: string, count?: number) => (count === undefined ? text : `${text} (${count})`);
  return (
    <>
      <ToggleGroup
        className="hidden flex-wrap justify-start md:flex"
        variant="outline"
        size="sm"
        value={[value ?? "all"]}
        onValueChange={(next) => {
          const selected = next[0];
          onChange(!selected || selected === "all" ? null : (selected as ToolCategory));
        }}
      >
        <ToggleGroupItem value="all">{label("All", total)}</ToggleGroupItem>
        {TOOL_CATEGORIES.map((category) => (
          <ToggleGroupItem key={category} value={category}>
            {label(CATEGORY_LABELS[category], counts ? (counts[category] ?? 0) : undefined)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <NativeSelect
        className="md:hidden"
        aria-label="Filter by category"
        value={value ?? "all"}
        onChange={(event) => {
          const selected = event.target.value;
          onChange(selected === "all" ? null : (selected as ToolCategory));
        }}
      >
        <NativeSelectOption value="all">{label("All categories", total)}</NativeSelectOption>
        {TOOL_CATEGORIES.map((category) => (
          <NativeSelectOption key={category} value={category}>
            {label(CATEGORY_LABELS[category], counts ? (counts[category] ?? 0) : undefined)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </>
  );
}
