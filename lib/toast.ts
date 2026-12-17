import { toast } from "sonner";
import { errorMessage } from "@/lib/errors";

/** Runs a mutation, showing a success toast or the server's safe error message. */
export async function withToast<T>(
  action: () => Promise<T>,
  success: string,
): Promise<{ ok: true; value: T } | { ok: false }> {
  try {
    const value = await action();
    toast.success(success);
    return { ok: true, value };
  } catch (error) {
    toast.error(errorMessage(error));
    return { ok: false };
  }
}
