import { v, type Infer } from "convex/values";
import type { LoanStatus, NotificationEventType, ToolCategory, ToolCondition } from "./domain";

// Literal unions mirror the constants in ./domain.ts. A type-level check at the
// bottom of this file fails compilation if the two ever drift apart.

export const vToolCategory = v.union(
  v.literal("power_tools"),
  v.literal("hand_tools"),
  v.literal("garden"),
  v.literal("kitchen"),
  v.literal("camping"),
  v.literal("cleaning"),
  v.literal("other"),
);

export const vToolCondition = v.union(
  v.literal("new"),
  v.literal("like_new"),
  v.literal("good"),
  v.literal("fair"),
  v.literal("worn"),
);

export const vToolStatus = v.union(
  v.literal("active"),
  /** Deleted by its owner. Kept so loan history stays intact. */
  v.literal("deleted"),
  /** Removed by an admin (moderation). */
  v.literal("removed"),
);

export const vLoanStatus = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);

export const vUserRole = v.union(v.literal("user"), v.literal("admin"));

export const vNotificationEventType = v.union(
  v.literal("request.created"),
  v.literal("request.approved"),
  v.literal("request.declined"),
  v.literal("request.cancelled"),
  v.literal("loan.returned"),
);

export const vAutomationKind = v.union(
  /** Convex -> n8n event notification (workflow A). */
  v.literal("notification"),
  /** Daily overdue reminder written back by n8n (workflow B). */
  v.literal("reminder"),
  /** Failure reported by the n8n error workflow (workflow C). */
  v.literal("failure"),
);

export const vAutomationStatus = v.union(
  /** Stored in the outbox, delivery to n8n scheduled. */
  v.literal("queued"),
  /** n8n accepted the signed event (HTTP 202). */
  v.literal("dispatched"),
  /** n8n confirmed the email went out. */
  v.literal("sent"),
  /** Delivery or sending failed after retries. Visible in the UI. */
  v.literal("failed"),
);

export const vAuditAction = v.union(
  v.literal("tool.created"),
  v.literal("tool.updated"),
  v.literal("tool.deleted"),
  v.literal("tool.removed_by_admin"),
  v.literal("loan.requested"),
  v.literal("loan.approved"),
  v.literal("loan.declined"),
  v.literal("loan.auto_declined"),
  v.literal("loan.cancelled"),
  v.literal("loan.returned"),
  v.literal("user.trusted_lender_granted"),
  v.literal("user.trusted_lender_revoked"),
  v.literal("user.role_changed"),
);

export type AuditAction = Infer<typeof vAuditAction>;
export type AutomationStatus = Infer<typeof vAutomationStatus>;

// --- drift checks against ./domain.ts ------------------------------------
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const _categoriesMatch: Same<Infer<typeof vToolCategory>, ToolCategory> = true;
const _conditionsMatch: Same<Infer<typeof vToolCondition>, ToolCondition> = true;
const _loanStatusesMatch: Same<Infer<typeof vLoanStatus>, LoanStatus> = true;
const _eventTypesMatch: Same<Infer<typeof vNotificationEventType>, NotificationEventType> = true;
void [_categoriesMatch, _conditionsMatch, _loanStatusesMatch, _eventTypesMatch];
