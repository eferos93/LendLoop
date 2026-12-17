"use client";

import { useUser } from "@clerk/nextjs";
import { useConvexAuth, useMutation } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

/**
 * Makes sure the signed-in Clerk user has a row in Convex (users.store) and
 * reports readiness. Pattern from https://docs.convex.dev/auth/database-auth.
 * Using a client call instead of Clerk webhooks keeps local setup free of
 * public URLs; the mutation itself trusts only the verified JWT.
 */
export function useStoreUser() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const { user } = useUser();
  const [userId, setUserId] = useState<Id<"users"> | null>(null);
  const [failed, setFailed] = useState(false);
  const storeUser = useMutation(api.users.store);

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    storeUser({})
      .then((id) => {
        if (!cancelled) setUserId(id);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      setUserId(null);
      setFailed(false);
    };
    // Re-sync when a different Clerk user signs in.
  }, [isAuthenticated, storeUser, user?.id]);

  return {
    isLoading: isLoading || (isAuthenticated && userId === null && !failed),
    isAuthenticated: isAuthenticated && userId !== null,
    failed,
  };
}
