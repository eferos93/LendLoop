import { ConvexError } from "convex/values";
import type { AppErrorData } from "@/convex/lib/errors";

/**
 * User-facing message for an error thrown by a Convex function. Application
 * errors carry a safe message; anything else gets a generic one so internal
 * details never reach the UI.
 */
export function errorMessage(error: unknown): string {
  if (error instanceof ConvexError) {
    const data = error.data as Partial<AppErrorData> | string;
    if (typeof data === "string") return data;
    if (data?.message) return data.message;
  }
  return "Something went wrong. Please try again.";
}
