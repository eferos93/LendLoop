"use client";

import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import { ArrowRight, LogIn } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Header controls on public pages (client-side auth state, no request reads). */
export function HeaderAuthControls() {
  return (
    <div className="flex items-center gap-2">
      <Show when="signed-out">
        <SignInButton mode="modal">
          <Button size="sm" variant="outline">
            <LogIn data-icon="inline-start" />
            Sign in
          </Button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <Button size="sm" variant="ghost" render={<Link href="/tools" />}>
          Open app
        </Button>
        <UserButton />
      </Show>
    </div>
  );
}

/** The landing page call to action required by the brief. */
export function HeroCta() {
  return (
    <>
      <Show when="signed-out">
        <SignInButton mode="modal">
          <Button size="lg">
            Sign in to lend or borrow
            <ArrowRight data-icon="inline-end" />
          </Button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <Button size="lg" render={<Link href="/tools" />}>
          Browse tools
          <ArrowRight data-icon="inline-end" />
        </Button>
      </Show>
    </>
  );
}
