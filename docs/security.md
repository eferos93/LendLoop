# Security and data minimization

This is a small community app, but it handles personal data (names, emails,
who borrows what) and runs automations that send email on users' behalf. The
design treats the backend as the only trust boundary and keeps personal data
to what each feature needs.

## Threat model (short)

| Threat | Mitigation |
| --- | --- |
| A user edits or approves something that isn't theirs | Authorization in every Convex function; owner/borrower/admin checks on the server; IDs from clients are never trusted for identity |
| Privilege escalation to admin | Role lives in Convex, never in the JWT or client input; `users.store` always creates plain users; the first admin is granted from the CLI via an **internal** mutation |
| Forged or tampered automation calls | HMAC-SHA256 over the raw body, separate keys per direction, verified before parsing |
| Replay of a captured request | `sentAt` within ±5 min and body `type` bound to the endpoint; writes are idempotent so replays change nothing; the one read (overdue query) also needs a single-use `nonce` (409 on reuse) |
| Duplicate emails or records on retries | Idempotency keys everywhere: `eventId` (deduped in n8n), `reminder:<loanId>:<date>`, `failure:<executionId>` |
| Leaking personal data publicly | Public query returns `{ name, category }` only, enforced by a Convex return validator |
| Over-sharing between users | First names only until a request is approved; emails are shown to the two parties only while a loan is active |
| Secrets leaking via the repo or workflow exports | Secrets only in gitignored env files and n8n's encrypted credential store; CI check scans exported workflows |
| Spam through the notification pipeline | Per-user rate limits on borrow requests and listings (`@convex-dev/rate-limiter`) |
| SSRF from n8n | n8n SSRF protection on, allow-listing only the Convex host and Mailpit |
| Email HTML or header injection | User values are HTML-escaped in templates; subjects forced to one line; descriptions normalized server-side |

## Authentication and authorization

- **Clerk** authenticates users. Convex validates the Clerk JWT (`issuer` =
  `CLERK_JWT_ISSUER_DOMAIN`, `aud` = `convex`) on every request.
- **Every public Convex function** goes through `userQuery` / `userMutation` /
  `adminQuery` / `adminMutation` ([convex/lib/auth.ts](../convex/lib/auth.ts)), which load
  the caller by `tokenIdentifier` and reject unauthenticated or non-admin calls.
  Ownership is checked against the stored document, not request arguments.
- Next.js pages call `auth.protect()` (Clerk's resource-based pattern). That is
  UX, not security: the UI could be bypassed entirely and the backend would
  still refuse.

| Action | Owner | Borrower | Other user | Admin |
| --- | :-: | :-: | :-: | :-: |
| Create / edit / delete own listing | ✓ | | | own only |
| Request to borrow | | ✓ (not own tool) | ✓ | ✓ |
| Approve / decline / mark returned | ✓ | | | |
| Cancel request | | ✓ | | |
| View all loans, remove any listing, set Trusted Lender, audit log, automation health | | | | ✓ |

Admins deliberately cannot approve loans on someone's behalf. Moderation is
about removing listings, not acting as users. These rules are covered by tests
(`convex/*.test.ts`).

## Integration security (Convex ↔ n8n)

```
X-LendLoop-Signature: sha256=<hex HMAC-SHA256(secret, raw request body)>
body: { "type": "...", "sentAt": <ms>, "nonce": "<random>", ...payload }
```

- **Raw-body signatures.** Both sides sign and verify the exact bytes on the
  wire. n8n's Webhook node exposes the raw body as binary data and the Crypto
  node HMACs it, keyed by a **Crypto credential**. The secret is never in the
  workflow JSON, and n8n's env access stays blocked
  (`N8N_BLOCK_ENV_ACCESS_IN_NODE=true`).
- **Constant-time comparison**: `crypto.subtle.verify` in Convex, a
  length-checked XOR loop in n8n.
- **Separate keys per direction** (`CONVEX_TO_N8N_*`, `N8N_TO_CONVEX_*`): a leaked
  n8n credential cannot forge events into n8n, and vice versa.
- **Verification order** in Convex: size limit → signature → parse → schema
  (strict, unknown fields rejected) → freshness → single-use nonce (overdue
  query only). Unauthenticated input is never parsed.
- **Why nonces only on the read:** n8n's node-level retries resend the identical
  signed bytes. Write-backs are idempotent by business key, so a retried (or
  replayed) write converges to the same state and needs no nonce. Burning nonces
  there would turn every legitimate retry into a 409 false alarm. Replaying the
  overdue query would return personal data, so it stays single-use.
- Responses carry only an error code (`invalid_signature`, `stale_request`, …),
  never internals.

## Data minimization

| Where | What is shared | What is not |
| --- | --- | --- |
| Public landing page | Tool name, category, for available tools | Owners, descriptions, ids, loan details |
| Signed-in browse | Description, condition, owner's **first name**, Trusted Lender badge, booked date ranges | Owner email, borrower identities |
| Between two users | First names; **emails only while the loan is approved** (to arrange pickup) | Emails before approval or after return |
| Convex → n8n event | Recipient email + first name, counterpart first name, tool name, dates, optional decline reason, a link | Internal ids (besides an opaque event id), last names, other users |
| n8n → Convex reminder query | Borrower email + first name, lender first name, tool name, due date | Anything else about the loan or users |
| n8n storage | Successful executions are **not stored** (they contain emails); failed ones are kept 7 days for debugging, then pruned | — |
| Activity shown to users | Notification kind, status and time | Error details (admins only) |

## Secrets

- `npm run setup` generates 256-bit keys and the n8n owner password (bcrypt-hashed
  for n8n) into gitignored files with mode `600`: `n8n/.env`, `.env.convex.local`.
  Clerk keys live in `.env.local`. Only `*.example` files are committed.
- n8n credentials are built from env at provisioning time, encrypted by n8n with
  `N8N_ENCRYPTION_KEY`; the plaintext temp file is deleted immediately.
- `scripts/check-n8n-workflows.mjs` (run in CI) fails if a workflow export contains
  any local secret value or secret-shaped string, pinned data, or credentials
  stored as anything other than `{ id, name }`.

## Other hardening

- Input validation on every argument (Convex validators) plus normalization
  and length limits server-side; the UI mirrors the limits only for feedback.
- Rate limits on borrow requests (token bucket, 5 burst / 20 per hour) and new
  listings.
- n8n: SSRF protection with a hostname allow-list, public REST API disabled,
  settings-file permissions enforced, task runners in secure mode (default),
  bound to `127.0.0.1` only. Mailpit's UI is also localhost-only.
- Next.js: `X-Frame-Options: DENY`, `nosniff`, strict referrer policy,
  restrictive permissions policy.
- Audit log of admin actions and loan transitions.
- Dependency audit in CI (`npm audit`); a vulnerable transitive `minimatch` is
  pinned to a patched version via `overrides`.

## Known gaps (see production notes)

- No Content-Security-Policy yet (needs the deployed Clerk/Convex origins).
- Single shared HMAC key per direction with no key ids: rotation means a short
  dual-key window (see docs/production.md).
- `N8N_SECURE_COOKIE=false` and plain HTTP are for localhost only.
