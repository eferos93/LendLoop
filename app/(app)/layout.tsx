import type { ReactNode } from "react";
import { AppGate } from "@/components/app/app-gate";
import { AppHeader } from "@/components/app/app-header";

/** Shell for the signed-in area. Static, so it is part of the prerendered shell. */
export default function AppLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <AppGate>{children}</AppGate>
      </main>
    </>
  );
}
