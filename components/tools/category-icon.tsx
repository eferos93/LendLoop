import {
  CookingPot,
  Drill,
  Hammer,
  Package,
  SprayCan,
  Sprout,
  Tent,
  type LucideIcon,
} from "lucide-react";
import type { ToolCategory } from "@/convex/lib/domain";
import { cn } from "@/lib/utils";

const ICONS: Record<ToolCategory, LucideIcon> = {
  power_tools: Drill,
  hand_tools: Hammer,
  garden: Sprout,
  kitchen: CookingPot,
  camping: Tent,
  cleaning: SprayCan,
  other: Package,
};

export function CategoryIcon({ category, className }: { category: ToolCategory; className?: string }) {
  const Icon = ICONS[category];
  return (
    <span
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground",
        className,
      )}
    >
      <Icon className="size-4.5" aria-hidden />
    </span>
  );
}
