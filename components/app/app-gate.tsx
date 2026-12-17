"use client";

import { SignInButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { CircleAlert, LogIn } from "lucide-react";
import type { ReactNode } from "react";
import { CurrentUserProvider } from "@/components/app/current-user";
import { PageSkeleton } from "@/components/page-skeleton";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { api } from "@/convex/_generated/api";
import { useStoreUser } from "@/hooks/use-store-user";

/**
 * Renders the signed-in app only once Convex has accepted the Clerk token and
 * the user's row exists. Pages already call auth.protect() on the server;
 * this covers the client side (token refresh, sign-out in another tab).
 */
export function AppGate({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated, failed } = useStoreUser();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");

  if (failed) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CircleAlert />
          </EmptyMedia>
          <EmptyTitle>We couldn&apos;t load your account</EmptyTitle>
          <EmptyDescription>
            The backend rejected your session. Check that the Clerk issuer is configured in
            Convex, then reload.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  if (isLoading || (isAuthenticated && me === undefined)) return <PageSkeleton />;
  if (!isAuthenticated || !me) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LogIn />
          </EmptyMedia>
          <EmptyTitle>You&apos;re signed out</EmptyTitle>
          <EmptyDescription>Sign in to lend and borrow tools.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <SignInButton mode="modal">
            <Button>Sign in</Button>
          </SignInButton>
        </EmptyContent>
      </Empty>
    );
  }
  return <CurrentUserProvider user={me}>{children}</CurrentUserProvider>;
}
