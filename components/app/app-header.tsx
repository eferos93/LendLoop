"use client";

import { UserButton } from "@clerk/nextjs";
import { useConvexAuth, useQuery } from "convex/react";
import { Inbox, LayoutGrid, ListChecks, Menu, Package, Shield } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Logo } from "@/components/brand/logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { api } from "@/convex/_generated/api";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/tools", label: "Browse", icon: LayoutGrid },
  { href: "/my/listings", label: "My listings", icon: Package },
  { href: "/my/requests", label: "My requests", icon: ListChecks },
  { href: "/incoming", label: "Incoming requests", icon: Inbox },
] as const;

function useNavItems() {
  const { isAuthenticated } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const pending = useQuery(api.loans.pendingIncomingCount, me ? {} : "skip");
  const items: { href: string; label: string; icon: typeof Inbox; count?: number }[] = NAV.map((item) =>
    item.href === "/incoming" ? { ...item, count: pending ?? undefined } : { ...item },
  );
  // The admin entry is only a convenience; admin pages are authorized server-side.
  if (me?.role === "admin") items.push({ href: "/admin", label: "Admin", icon: Shield });
  return items;
}

function NavLinks({ onNavigate, vertical }: { onNavigate?: () => void; vertical?: boolean }) {
  const pathname = usePathname();
  const items = useNavItems();
  return (
    <nav className={cn("flex gap-1", vertical ? "flex-col" : "items-center")}>
      {items.map(({ href, label, icon: Icon, count }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Button
            key={href}
            variant={active ? "secondary" : "ghost"}
            size="sm"
            className={cn(vertical && "justify-start")}
            render={<Link href={href} onClick={onNavigate} aria-current={active ? "page" : undefined} />}
          >
            <Icon data-icon="inline-start" />
            {label}
            {count ? (
              <Badge className="ml-1 h-5 min-w-5 px-1.5" aria-label={`${count} pending`}>
                {count}
              </Badge>
            ) : null}
          </Button>
        );
      })}
    </nav>
  );
}

export function AppHeader() {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-4 px-4">
        <Logo href="/tools" />
        <div className="hidden flex-1 lg:flex">
          <NavLinks />
        </div>
        <div className="ml-auto flex items-center gap-2">
          <UserButton />
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger
              render={<Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu" />}
            >
              <Menu />
            </SheetTrigger>
            <SheetContent side="left" className="w-72">
              <SheetHeader>
                <SheetTitle>Menu</SheetTitle>
              </SheetHeader>
              <div className="px-4">
                <NavLinks vertical onNavigate={() => setOpen(false)} />
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
