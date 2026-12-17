/**
 * Domain constants shared by the Convex backend and the Next.js frontend.
 * Keep this file free of server-only imports so the UI can import it too.
 */

export const TOOL_CATEGORIES = [
  "power_tools",
  "hand_tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "other",
] as const;
export type ToolCategory = (typeof TOOL_CATEGORIES)[number];

export const CATEGORY_LABELS = {
  power_tools: "Power tools",
  hand_tools: "Hand tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  cleaning: "Cleaning",
  other: "Other",
} as const satisfies Record<ToolCategory, string>;

export const TOOL_CONDITIONS = ["new", "like_new", "good", "fair", "worn"] as const;
export type ToolCondition = (typeof TOOL_CONDITIONS)[number];

export const CONDITION_LABELS = {
  new: "New",
  like_new: "Like new",
  good: "Good",
  fair: "Fair",
  worn: "Well used",
} as const satisfies Record<ToolCondition, string>;

export const LOAN_STATUSES = ["pending", "approved", "declined", "cancelled", "returned"] as const;
export type LoanStatus = (typeof LOAN_STATUSES)[number];

/** Input limits, enforced server-side (and mirrored in the UI for nicer errors). */
export const LIMITS = {
  toolNameMax: 80,
  toolDescriptionMax: 500,
  requestMessageMax: 300,
  removalReasonMax: 200,
  declineReasonMax: 200,
  /** Longest loan a borrower can request, in days (inclusive range). */
  maxLoanDays: 30,
  /** How far ahead a loan may start, in days. */
  maxAdvanceDays: 180,
} as const;

/** Availability of a tool on a given day, derived from its approved loans. */
export type AvailabilityStatus = "available" | "on_loan" | "overdue";

/**
 * Notification event types sent from Convex to n8n (workflow A).
 * The set is intentionally small and stable: n8n switches on it.
 */
export const NOTIFICATION_EVENT_TYPES = [
  "request.created",
  "request.approved",
  "request.declined",
  "request.cancelled",
  "loan.returned",
] as const;
export type NotificationEventType = (typeof NOTIFICATION_EVENT_TYPES)[number];

/** Clock-skew/replay window for signed automation requests (both directions). */
export const SIGNATURE_TOLERANCE_MS = 5 * 60 * 1000;
export const SIGNATURE_HEADER = "x-lendloop-signature";
