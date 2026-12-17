"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";

export type CurrentUser = NonNullable<FunctionReturnType<typeof api.users.me>>;

const CurrentUserContext = createContext<CurrentUser | null>(null);

export function CurrentUserProvider({ user, children }: { user: CurrentUser; children: ReactNode }) {
  return <CurrentUserContext.Provider value={user}>{children}</CurrentUserContext.Provider>;
}

/** The signed-in user's Convex profile. Only usable below <AppGate>. */
export function useCurrentUser(): CurrentUser {
  const user = useContext(CurrentUserContext);
  if (user === null) throw new Error("useCurrentUser must be used inside <AppGate>.");
  return user;
}

/** Same, but returns null outside the gate (e.g. in the header). */
export function useOptionalCurrentUser(): CurrentUser | null {
  return useContext(CurrentUserContext);
}
