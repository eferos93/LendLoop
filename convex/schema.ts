import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  vAuditAction,
  vAutomationKind,
  vAutomationStatus,
  vLoanStatus,
  vNotificationEventType,
  vToolCategory,
  vToolCondition,
  vToolStatus,
  vUserRole,
} from "./lib/validators";

export default defineSchema({
  /** One row per Clerk user, created on first sign-in (see users.store). */
  users: defineTable({
    /** Stable identity key from the JWT (issuer + subject). */
    tokenIdentifier: v.string(),
    clerkUserId: v.string(),
    email: v.string(),
    name: v.string(),
    imageUrl: v.optional(v.string()),
    role: vUserRole,
    isTrustedLender: v.boolean(),
    trustedLenderSince: v.optional(v.number()),
  })
    .index("by_tokenIdentifier", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: vToolCategory,
    condition: vToolCondition,
    description: v.string(),
    status: vToolStatus,
    removedBy: v.optional(v.id("users")),
    removedReason: v.optional(v.string()),
    removedAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_ownerId_and_status", ["ownerId", "status"])
    .index("by_status_and_category", ["status", "category"]),

  /** A borrow request; once approved it is the loan itself. */
  loans: defineTable({
    toolId: v.id("tools"),
    /** Denormalised from the tool so "incoming requests" is a single index read. */
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    /** Inclusive calendar dates, "YYYY-MM-DD". */
    startDate: v.string(),
    endDate: v.string(),
    message: v.optional(v.string()),
    status: vLoanStatus,
    decidedAt: v.optional(v.number()),
    declineReason: v.optional(v.string()),
    cancelledAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
  })
    .index("by_toolId_and_status", ["toolId", "status"])
    .index("by_borrowerId", ["borrowerId"])
    .index("by_ownerId", ["ownerId"])
    .index("by_status_and_endDate", ["status", "endDate"]),

  /**
   * Transactional outbox + automation activity log.
   * - notification: Convex -> n8n events (status queued -> dispatched -> sent|failed)
   * - reminder: overdue reminders written back by n8n (sent|failed)
   * - failure: errors reported by the n8n error workflow
   */
  automationEvents: defineTable({
    kind: vAutomationKind,
    /** Notification event type, "loan.overdue" for reminders, "workflow.error" for failures. */
    type: v.union(vNotificationEventType, v.literal("loan.overdue"), v.literal("workflow.error")),
    /** Unique per logical event; makes every write-back idempotent. */
    idempotencyKey: v.string(),
    loanId: v.optional(v.id("loans")),
    recipientId: v.optional(v.id("users")),
    status: vAutomationStatus,
    attempts: v.number(),
    lastError: v.optional(v.string()),
    n8nExecutionId: v.optional(v.string()),
    /** Link to the failed n8n execution (failures only). */
    n8nExecutionUrl: v.optional(v.string()),
    workflowName: v.optional(v.string()),
    /** Extra non-personal context, e.g. an auto-decline reason. */
    detail: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_idempotencyKey", ["idempotencyKey"])
    .index("by_loanId", ["loanId"])
    .index("by_kind_and_status", ["kind", "status"])
    .index("by_status", ["status"]),

  /** One-time nonces of signed n8n -> Convex requests (replay protection). */
  requestNonces: defineTable({
    nonce: v.string(),
    expiresAt: v.number(),
  })
    .index("by_nonce", ["nonce"])
    .index("by_expiresAt", ["expiresAt"]),

  /** Append-only record of admin actions and loan state changes. */
  auditLog: defineTable({
    /** Unset for automation/CLI actions. */
    actorId: v.optional(v.id("users")),
    actorLabel: v.string(),
    action: vAuditAction,
    targetTable: v.union(v.literal("tools"), v.literal("loans"), v.literal("users")),
    targetId: v.string(),
    detail: v.optional(v.string()),
  }).index("by_targetId", ["targetId"]),
});
