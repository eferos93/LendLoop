# Running LendLoop in production

The local setup optimizes for "clone and run in ten minutes". For production I
would change the following.

## Hosting and environments

- **Convex**: a cloud production deployment (`npx convex deploy`, run from the
  Vercel build with a deploy key), with separate dev/preview deployments. Declared
  env vars in `convex.config.ts` make a misconfigured deploy fail instead of
  starting broken.
- **Next.js on Vercel** (or similar), with a strict **Content-Security-Policy**
  listing the Clerk and Convex origins, HSTS, and the existing security headers.
- **Clerk production instance** on our own domain: email verification required,
  bot protection and breached-password checks on, MFA available
  (`clerk security audit` covers most of this). Consider Clerk Organizations if
  neighbourhoods become separate tenants.
- **n8n** self-hosted behind TLS (or n8n Cloud): Postgres instead of SQLite,
  queue mode with workers for horizontal scale, external task runners
  (`n8nio/runners`) for stronger Code-node isolation, SSO, the public API off,
  backups of the database and of `N8N_ENCRYPTION_KEY`. Remove
  `N8N_SECURE_COOKIE=false`.
- The n8n base URL would come from per-environment config instead of the "Config"
  node (n8n Enterprise variables or external secrets, or templating at deploy time).

## Email

- A transactional provider (Amazon SES, Postmark, Resend) with SPF, DKIM and DMARC,
  bounce and complaint webhooks, and an unsubscribe/notification-preferences page.
- Store notification preferences per user and honour them in Convex before
  enqueueing (data minimization: don't email people who opted out).

## Secrets and keys

- Secrets in a manager (Vercel/Convex env, AWS Secrets Manager or Vault, n8n
  external secrets), never in files on disk.
- **Key rotation without downtime**: add a key id to the signature header
  (`X-LendLoop-Signature: v1,kid=2026-12,sha256=…`) and accept the current and
  previous key during a rotation window.
- Scheduled rotation of the HMAC keys and the Clerk secret key.

## Reliability and observability

- **Error tracking**: Sentry for Next.js and Convex actions; Convex log streams
  to Datadog (or Axiom); n8n log streaming and Prometheus metrics (`/metrics`).
- **Alerting**: route the n8n error workflow to on-call (Slack/PagerDuty), and alert
  on Convex outbox health (`failed` > 0, events stuck in `dispatched` > 15 min).
- **Admin "retry" action** for failed notifications (re-enqueue with the same
  event id, so n8n's dedupe still holds) and a dead-letter view.
- A **reconciliation job**: events accepted by n8n but never confirmed get
  re-checked, instead of only being flagged.
- Dashboard counts are capped, bounded reads today; at scale they would move to
  `@convex-dev/aggregate` (O(log n) counts maintained in the same mutations).
- Load and soak tests for the overdue scan. It is index-backed and bounded at 100
  loans per run today; production would paginate through all overdue loans.

## Data protection (healthcare-grade habits)

- A data processing inventory: Clerk (identity), Convex (app data), n8n and the
  email provider (processors). DPAs in place, data residency chosen per region.
- **Retention**: purge `automationEvents`, `auditLog` details and old loans after a
  defined period; n8n keeps failed executions for 7 days already.
- User **data export and deletion** (GDPR): a self-service flow deleting the
  Convex rows and the Clerk user, with tombstones in the audit log.
- Field-level minimization in logs: never log payload bodies, only event ids.
- Regular access reviews of admin accounts; admin actions are already audited.

## Testing and delivery

- Keep the existing CI (typecheck, lint, convex-test suites, workflow secret
  scan, `npm audit`), plus **Playwright end-to-end tests** with Clerk testing
  tokens against a preview deployment.
- Contract tests for the n8n payloads (the Convex validators already define the
  contract; export them as JSON Schema for the n8n side).
- Promote n8n workflows through environments with git-backed source control
  (n8n Enterprise) or the existing export/provision scripts in CI.
