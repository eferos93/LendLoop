# LendLoop

**Borrow what you need. Lend what you don't.**

A neighborhood tool-lending board. Neighbors list tools, request to borrow them for
a date range, and get automated email notifications and overdue reminders through
n8n.

Built with **Next.js 16** (App Router) · **Clerk** · **Convex** · **n8n 3** · TypeScript.

| | |
| --- | --- |
| Public page | LendLoop name and tagline, live list of available tools (name and category only), "Sign in to lend or borrow" |
| Lend | List a tool (name, category, condition, description); edit or delete your listings |
| Borrow | Browse all tools with live availability and a category filter; request dates on a calendar that greys out booked days |
| Decide | Approve or decline incoming requests (overlapping requests auto-decline); mark loans returned |
| Views | My listings · My requests · Incoming requests, with per-loan automation activity ("Overdue reminder sent · 2 days ago") |
| Admin | All loans, remove any listing, Trusted Lender badges, automation health (failures, link to the n8n execution), audit log |
| Automation | n8n: request notifications, daily overdue reminders, and an error workflow. All calls are HMAC-signed, idempotent and retried |

> Deeper dives: [architecture](docs/architecture.md) · [security and data minimization](docs/security.md) · [production notes](docs/production.md)

---

## Quick start (about 10 minutes)

**You need:** Node.js 24 (or 22.12+, see `.nvmrc`), Docker Desktop, and a free
[Clerk](https://clerk.com) account. **No Convex account is needed**: Convex runs as
a local deployment.

```bash
npm install
```

### 1. Clerk (2 minutes)

1. In the [Clerk dashboard](https://dashboard.clerk.com), create an application
   (email + password is enough; add Google if you like).
2. Open **Integrations → Convex** ([direct link](https://dashboard.clerk.com/apps/setup/convex))
   and click **Activate**. Copy the **Frontend API URL**
   (`https://xxxx-xx-00.clerk.accounts.dev`).
3. Put your API keys into `.env.local` (see [`.env.example`](.env.example)), either
   by copying them from **API keys**, or with `npx clerk@latest auth login` followed by
   `npx clerk@latest env pull`.

### 2. Generate local secrets

```bash
npm run setup -- --clerk-issuer=https://xxxx-xx-00.clerk.accounts.dev
```

This writes two gitignored files, mode `600`: `n8n/.env` (n8n encryption key, owner
login, HMAC keys) and `.env.convex.local` (Convex env). Re-running never overwrites
existing values. It prints your **n8n login**.

### 3. Start the app and the backend

```bash
npm run dev           # Convex local backend + Next.js on http://localhost:3000
```

The first run downloads the Convex backend binary. The first deploy then reports
missing environment variables. **In a second terminal**, push them:

```bash
npm run convex:env    # sets the 5 Convex env vars from .env.convex.local
```

### 4. Start the automation stack

```bash
npm run n8n:up        # n8n + Mailpit; workflows are imported and published automatically
```

- n8n: http://localhost:5678 (login from step 2, also in `n8n/.env`)
- Mailpit, where every email lands: http://localhost:8025 (kept across restarts)

### 5. Make yourself admin and load demo data

Sign up at http://localhost:3000 first (in development Clerk accepts
`anything+clerk_test@example.com` with code `424242`), then:

```bash
npx convex run admin:setRole '{"email":"you@example.com","role":"admin"}'
npx convex run seed:demo '{"email":"you@example.com"}'
```

The seed adds two fictional neighbors and loans that involve you: one **overdue**
loan you borrowed, one of your tools lent out, and pending requests in both
directions.

### Demo script

1. **Incoming requests** → approve Sam's request for your pasta maker. Mailpit
   shows the approval email, and the card's activity goes *sending… → sent*.
2. **Browse** → request a tool. The owner's notification appears in Mailpit.
3. **Overdue reminder**: run `npm run n8n:remind` (or open *LendLoop – Overdue
   reminders* in n8n and click **Execute workflow**; it also runs daily at 09:00). You get a reminder for the
   overdue tent, and **My requests** shows "Overdue reminder sent". Run it again:
   no second email (idempotent).
4. **Failure handling**: `docker compose -f n8n/docker-compose.yml stop mailpit`,
   then approve or decline something. n8n retries, reports the failure, and the
   error workflow records it. **Admin → Automation** shows it. Start Mailpit again.
5. **Tampering**: `curl -X POST http://127.0.0.1:3211/automation/overdue-loans -d '{}'`
   returns `401 invalid_signature`.

---

## Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_SITE_URL`, `CONVEX_DEPLOYMENT` | `.env.local` | Written by `npx convex dev` |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | `.env.local` | Clerk API keys |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex env | Clerk Frontend API URL; Convex validates JWTs against it |
| `APP_URL` | Convex env | Links in emails |
| `N8N_NOTIFY_WEBHOOK_URL` | Convex env | Production webhook of workflow A |
| `CONVEX_TO_N8N_SIGNING_SECRET` | Convex env + `n8n/.env` | HMAC key, Convex → n8n |
| `N8N_TO_CONVEX_SIGNING_SECRET` | Convex env + `n8n/.env` | HMAC key, n8n → Convex |
| `N8N_ENCRYPTION_KEY` | `n8n/.env` | Encrypts n8n's credential store |
| `N8N_OWNER_EMAIL`, `N8N_OWNER_PASSWORD(_HASH)` | `n8n/.env` | n8n owner, provisioned from env |
| `GENERIC_TIMEZONE`, `N8N_VERSION`, `MAILPIT_VERSION` | `n8n/.env` | Schedule timezone and pinned images |

Convex env vars are **declared** in [`convex/convex.config.ts`](convex/convex.config.ts):
typed access, and a deploy fails if one is missing. Templates:
[`.env.example`](.env.example), [`.env.convex.example`](.env.convex.example),
[`n8n/.env.example`](n8n/.env.example).

## How it works

```
Browser ── Clerk JWT ──► Convex (RBAC in every function)
                           │  mutation = state change + outbox row + delivery job (one transaction)
                           ▼
                    Workpool ── HMAC POST, retries ──► n8n A: verify → 202 → dedupe → email → signed result
n8n B (daily) ── signed query / write-back ──► Convex HTTP actions (verify, freshness, idempotent)
n8n C (error workflow) ── signed failure report ──► Convex → Admin "Automation" tab
```

- **Transactional outbox.** Every loan change and its notification are committed
  together. A Convex [Workpool](https://www.convex.dev/components/workpool)
  delivers events with exponential backoff (6 attempts) and marks them
  `dispatched`, or `failed` with the reason. Nothing is lost silently.
- **Two acknowledgements.** n8n answers 202 once it has verified and accepted an
  event, then reports `sent` or `failed` after emailing, so the UI shows the real
  outcome.
- **Idempotency everywhere.** Event ids are deduplicated in n8n across executions;
  reminders are keyed `reminder:<loanId>:<date>`; failure records by execution
  id. Retries and re-runs converge to one email and one record.
- **Signed both ways.** HMAC-SHA256 over the raw body; `sentAt` freshness (±5 min);
  body `type` bound to the endpoint; one key per direction; a single-use nonce on
  the one read that returns personal data.
  In n8n the keys live in **Crypto credentials**, so the workflow JSON contains no
  secrets and env access stays disabled.

The full design, with sequence diagrams, is in [docs/architecture.md](docs/architecture.md).

## Security and data minimization (summary)

- **Authorization lives in Convex**, not the UI: `userQuery`/`userMutation`/`adminQuery`/`adminMutation`
  wrappers plus ownership checks. Roles are stored in Convex; the first admin is
  granted from the CLI via an internal mutation.
- **The public query returns `{ name, category }` only**, enforced by a return
  validator. Signed-in users see first names; **emails are shared only between the
  two parties while a loan is approved**.
- **n8n gets only what an email needs**, stores no successful executions, and keeps
  failed ones for 7 days. SSRF protection is on with an allow-list; the API is off;
  ports are bound to localhost.
- **Secrets** live only in gitignored env files and n8n's encrypted credential store.
  CI scans the exported workflows for secrets.

Details and the threat model: [docs/security.md](docs/security.md).

## Testing

```bash
npm run verify        # typecheck + lint + tests + workflow secret check
```

40 backend tests ([convex-test](https://docs.convex.dev/testing/convex-test), no
running backend needed) cover:

- the authorization matrix and the public data shape;
- loan rules: overlap, auto-decline, contact sharing;
- the outbox: signature, minimal payload, retry/backoff, fail-fast on 401;
- the signed endpoints: forged, stale, replayed and wrong-endpoint requests, idempotent write-backs, and n8n-style identical retries.

GitHub Actions runs the same checks plus `npm audit`.

## Project structure

```
app/                 Next.js routes: public landing page, (app)/ signed-in area, sign-in/up
components/          UI (shadcn/ui on Base UI), feature components (tools, loans, admin)
convex/              Backend: schema, functions, HTTP endpoints, automation outbox, tests
  lib/               Auth wrappers, validators, signing, dates, rate limits, audit log
  automation/        Outbox, delivery (Workpool), signed webhooks, idempotent records
n8n/                 docker-compose.yml, provisioning script, exported workflows (JSON)
scripts/             setup (secrets), n8n export, workflow secret check
docs/                Architecture, security, production notes
```

## Production

What I'd change to run this for real (Convex cloud, Vercel, Clerk production,
hardened n8n with Postgres and queue mode, a transactional email provider, key
rotation with key ids, Sentry/Datadog, retention, GDPR export and delete) is in
[docs/production.md](docs/production.md).

## Troubleshooting

- **"We couldn't load your account" after sign-in**: Convex rejects the Clerk token.
  Check that the Convex integration is activated in Clerk and that
  `CLERK_JWT_ISSUER_DOMAIN` matches the Frontend API URL, then `npm run convex:env`.
- **Emails stay "sending…"**: is n8n up (`npm run n8n:logs`)? Is
  `N8N_NOTIFY_WEBHOOK_URL` correct? Check **Admin → Automation** for failures.
- **n8n can't reach Convex**: Convex must be running (`npm run dev`). n8n calls
  `http://host.docker.internal:3211` (the "Config" node in each workflow).
- **Using a Convex cloud deployment instead**: Convex cloud can't reach your
  localhost. Expose n8n with `cloudflared tunnel --url http://localhost:5678`, set
  `N8N_NOTIFY_WEBHOOK_URL` to the tunnel URL, and point the Config nodes at
  `https://<deployment>.convex.site`.
- **Changed a workflow in the n8n UI?** Run `npm run n8n:export` to write it back to
  `n8n/workflows/`. Provisioning re-imports from there on every `n8n:up`.
