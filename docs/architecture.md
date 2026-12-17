# Architecture

## System overview

```mermaid
flowchart LR
  subgraph Browser
    UI["Next.js 16 app<br/>(React 19, shadcn/ui)"]
  end
  Clerk[("Clerk<br/>auth")]
  subgraph Convex["Convex (local deployment)"]
    F["Queries & mutations<br/>RBAC in every public function"]
    O[("automationEvents<br/>outbox + activity log")]
    W["Workpool<br/>retries + backoff"]
    H["HTTP actions<br/>/automation/*"]
  end
  subgraph Docker["Docker (n8n/docker-compose.yml)"]
    A["n8n · A: Request notification"]
    B["n8n · B: Overdue reminders"]
    C["n8n · C: Error handler"]
    M[("Mailpit<br/>SMTP + inbox UI")]
  end

  UI -- "sign in" --> Clerk
  UI -- "JWT (aud: convex) over WebSocket" --> F
  F -- "same transaction" --> O
  O --> W
  W -- "signed POST (HMAC)" --> A
  A -- SMTP --> M
  B -- SMTP --> M
  A -- "signed result" --> H
  B -- "signed query / write-back" --> H
  C -- "signed failure report" --> H
  A -. "on failure" .-> C
  B -. "on failure" .-> C
  C -- "alert" --> M
```

- **Next.js** renders the UI. Data reads/writes go straight from the browser to Convex
  over its WebSocket, authenticated with the Clerk session token (`aud: "convex"`).
  Pages call `auth.protect()` for a fast redirect, but **Convex is the security
  boundary**: every public function authorizes the caller itself.
- **Convex** holds all data and business rules. Loan state changes and their
  notifications are written in one transaction (outbox), and delivered to n8n by
  a Workpool with retries.
- **n8n** owns the automations: emailing, scheduling and failure alerting. It
  never touches the database directly; it talks to Convex only through four
  signed HTTP endpoints.
- **Mailpit** captures all email locally (http://localhost:8025).

## Data model

```mermaid
erDiagram
  users ||--o{ tools : owns
  users ||--o{ loans : "borrows (borrowerId)"
  users ||--o{ loans : "lends (ownerId)"
  tools ||--o{ loans : "is requested in"
  loans ||--o{ automationEvents : "has activity"
  users { string tokenIdentifier "unique key from JWT"
          string email
          string role "user | admin"
          bool isTrustedLender }
  tools { id ownerId
          string name
          string category
          string condition
          string status "active | deleted | removed" }
  loans { id toolId
          id ownerId "denormalised"
          id borrowerId
          string startDate "YYYY-MM-DD"
          string endDate
          string status "pending | approved | declined | cancelled | returned" }
  automationEvents { string kind "notification | reminder | failure"
          string idempotencyKey "unique per logical event"
          string status "queued | dispatched | sent | failed"
          number attempts }
```

Plus `requestNonces` (single-use nonces of the overdue query, purged hourly by a cron) and `auditLog`
(append-only record of admin actions and loan transitions).

Design notes:

- **One row per borrow request.** Approval turns the request into the loan; there
  is no second table to keep in sync. "Overdue" is derived (`approved && endDate <
  today`), never stored, so it cannot go stale.
- **Dates are calendar dates** (`YYYY-MM-DD` strings) because loans are about days,
  not instants. They compare correctly as strings and do not shift across time
  zones. Queries receive `today` from the caller (Convex queries must be
  deterministic); mutations use the server clock with one day of slack.
- **Soft deletes** for tools (`deleted` by owner, `removed` by admin) keep loan
  history and the audit trail intact.
- **Indexes for every access path** (`by_status_and_endDate` for the overdue
  scan, `by_toolId_and_status` for availability, …); reads are bounded with
  `take()`/pagination.

## Loan lifecycle

```mermaid
stateDiagram-v2
  [*] --> pending: borrower requests dates
  pending --> approved: owner approves
  pending --> declined: owner declines /<br/>auto-declined (overlap, listing removed)
  pending --> cancelled: borrower cancels
  approved --> cancelled: borrower cancels before start
  approved --> returned: owner marks returned
  declined --> [*]
  cancelled --> [*]
  returned --> [*]
```

Every transition is authorized (owner vs borrower), audited, and enqueues a
notification for the other party in the same transaction.

## Flow A: request notification (Convex → n8n)

```mermaid
sequenceDiagram
  autonumber
  participant U as Borrower (browser)
  participant CV as Convex mutation
  participant WP as Workpool action
  participant N as n8n workflow A
  participant MP as Mailpit
  U->>CV: loans.request(tool, dates)
  CV->>CV: validate · insert loan · insert automationEvent(queued) · enqueue delivery
  Note over CV: one transaction: all or nothing
  WP->>WP: build minimal payload, add sentAt + nonce, HMAC-SHA256
  WP->>N: POST /webhook/lendloop/request-events (X-LendLoop-Signature)
  N->>N: HMAC of raw body (Crypto credential) · constant-time compare · freshness
  alt invalid
    N-->>WP: 401/400 → NonRetryableError → event failed
  else valid
    N-->>WP: 202 Accepted → event dispatched
    N->>N: drop redeliveries (dedupe on eventId)
    N->>MP: send email (3 tries)
    N->>CV: signed POST /automation/notifications/result (sent | failed)
    CV->>CV: idempotent update → UI shows "Email sent"
  end
```

Two acknowledgements, two concerns: the HTTP 202 means "n8n has the event"
(transport), the signed write-back means "the email went out" (business). If n8n
is down, the Workpool retries with exponential backoff (2 s → 32 s, 6 attempts);
4xx responses (bad signature, invalid payload) fail fast instead of retrying.

## Flow B: daily overdue reminders (n8n → Convex)

```mermaid
sequenceDiagram
  autonumber
  participant S as n8n workflow B (09:00)
  participant H as Convex HTTP actions
  participant MP as Mailpit
  S->>H: signed POST /automation/overdue-loans {asOf}
  H->>H: verify · approved loans with endDate < asOf · skip already reminded today
  H-->>S: [{loanId, reminderKey, recipient, lender, tool, dueDate, daysOverdue, actionUrl}]
  loop each loan
    S->>MP: reminder email (3 tries, failures go to error output)
    S->>H: signed POST /automation/reminders {reminderKey, status}
    H->>H: upsert by reminderKey = reminder:<loanId>:<asOf> (idempotent)
  end
```

Re-running the workflow the same day sends nothing new (already-sent keys are
excluded), and retried write-backs converge to a single record.

## Flow C: error workflow

Workflows A and B set `settings.errorWorkflow` to **LendLoop – Error handler**.
When an execution fails after node-level retries, it posts a signed failure
record to `/automation/failures` (idempotent per execution id) and emails the
operators. The admin **Automation** tab shows failures, attempts, the failing
node, and a link to the n8n execution. Events accepted by n8n but never
confirmed within 15 minutes are flagged as *unconfirmed*.

## Provisioning

`docker compose up` starts n8n, then runs a one-shot `n8n-provision` container
once n8n is healthy. (n8n 3 creates its data-encryption key on the server's
first start, and importing credentials needs that key.) The container:

1. builds the three credentials (two Crypto/HMAC keys, Mailpit SMTP) from env vars
   into a private temp file, imports them (n8n encrypts them), deletes the file;
2. imports `n8n/workflows/*.json` (fixed workflow ids, so re-imports overwrite);
3. publishes the workflows; the running server activates their triggers within seconds.

The owner account comes from `N8N_INSTANCE_OWNER_*` env vars, so there is no
manual setup screen. The repository's workflow JSON is the source of truth;
`npm run n8n:export` writes UI edits back (normalised for clean diffs).
