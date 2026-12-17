import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { AuditAction } from "./validators";

type AuditTarget =
  | { table: "tools"; id: string }
  | { table: "loans"; id: string }
  | { table: "users"; id: string };

/**
 * Appends to the audit log inside the caller's transaction, so the entry is
 * recorded if and only if the change itself commits.
 */
export async function audit(
  ctx: MutationCtx,
  actor: Doc<"users"> | { system: string },
  action: AuditAction,
  target: AuditTarget,
  detail?: string,
): Promise<void> {
  const isUser = "_id" in actor;
  await ctx.db.insert("auditLog", {
    actorId: isUser ? actor._id : undefined,
    actorLabel: isUser ? actor.email : actor.system,
    action,
    targetTable: target.table,
    targetId: target.id,
    detail,
  });
}
