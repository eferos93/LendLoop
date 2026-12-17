/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as admin from "../admin.js";
import type * as automation_delivery from "../automation/delivery.js";
import type * as automation_outbox from "../automation/outbox.js";
import type * as automation_pool from "../automation/pool.js";
import type * as automation_records from "../automation/records.js";
import type * as automation_webhooks from "../automation/webhooks.js";
import type * as crons from "../crons.js";
import type * as http from "../http.js";
import type * as lib_audit from "../lib/audit.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_availability from "../lib/availability.js";
import type * as lib_dates from "../lib/dates.js";
import type * as lib_domain from "../lib/domain.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_input from "../lib/input.js";
import type * as lib_loanOps from "../lib/loanOps.js";
import type * as lib_rateLimits from "../lib/rateLimits.js";
import type * as lib_signing from "../lib/signing.js";
import type * as lib_validators from "../lib/validators.js";
import type * as loans from "../loans.js";
import type * as seed from "../seed.js";
import type * as tools from "../tools.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  admin: typeof admin;
  "automation/delivery": typeof automation_delivery;
  "automation/outbox": typeof automation_outbox;
  "automation/pool": typeof automation_pool;
  "automation/records": typeof automation_records;
  "automation/webhooks": typeof automation_webhooks;
  crons: typeof crons;
  http: typeof http;
  "lib/audit": typeof lib_audit;
  "lib/auth": typeof lib_auth;
  "lib/availability": typeof lib_availability;
  "lib/dates": typeof lib_dates;
  "lib/domain": typeof lib_domain;
  "lib/errors": typeof lib_errors;
  "lib/input": typeof lib_input;
  "lib/loanOps": typeof lib_loanOps;
  "lib/rateLimits": typeof lib_rateLimits;
  "lib/signing": typeof lib_signing;
  "lib/validators": typeof lib_validators;
  loans: typeof loans;
  seed: typeof seed;
  tools: typeof tools;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  notificationWorkpool: import("@convex-dev/workpool/_generated/component.js").ComponentApi<"notificationWorkpool">;
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
