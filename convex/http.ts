import { httpRouter } from "convex/server";
import {
  automationFailure,
  health,
  notificationResult,
  overdueLoans,
  reminderResult,
} from "./automation/webhooks";

/**
 * HTTP endpoints for n8n (served at NEXT_PUBLIC_CONVEX_SITE_URL, e.g.
 * http://127.0.0.1:3211 locally). All but /automation/health require a valid
 * HMAC signature; see convex/automation/webhooks.ts.
 */
const http = httpRouter();

http.route({ path: "/automation/health", method: "GET", handler: health });
http.route({ path: "/automation/notifications/result", method: "POST", handler: notificationResult });
http.route({ path: "/automation/overdue-loans", method: "POST", handler: overdueLoans });
http.route({ path: "/automation/reminders", method: "POST", handler: reminderResult });
http.route({ path: "/automation/failures", method: "POST", handler: automationFailure });

export default http;
