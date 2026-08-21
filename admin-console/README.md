# Peptonio Admin Console

Private web operations console for Smart Fitness / Peptonio.

## Deployment

- production hostname: `admin.peptonio.com`;
- backend authority: `https://api.peptonio.com`;
- hosting: standalone Vercel project with `admin-console` as Root Directory;
- the mobile application remains independent and never bundles this package.

## Security model

The browser talks only to the Next.js BFF. The BFF calls the backend server-to-server.

- access and refresh tokens are stored only in `HttpOnly` cookies;
- production cookies are `Secure` and `SameSite=Strict`;
- tokens are never stored in `localStorage` or exposed through `NEXT_PUBLIC_*`;
- login is accepted only after `/v1/admin/session` confirms admin authorization;
- every `/v1/admin/*` request repeats authentication plus the server-side admin gate;
- a missing/expired access cookie may trigger one bounded refresh-token rotation;
- protected multi-source reads are serialized so the single-use refresh token cannot be raced by the console itself;
- invalid/forbidden admin authority clears the web session, while transient upstream failures do not opportunistically destroy otherwise valid cookies;
- backend admin access remains fail-closed unless explicitly enabled.

Runtime activation remains server-only:

```dotenv
ADMIN_CONSOLE_ENABLED=true
ADMIN_USER_EMAILS=owner@example.com
```

`ADMIN_USER_EMAILS` is an exact-email allowlist, not persisted multi-role RBAC.

## Console environment

```dotenv
ADMIN_BACKEND_BASE_URL=https://api.peptonio.com
```

This variable is server-only. Outside Vercel production it must be explicitly configured; preview/dev environments do not silently fall through to the production backend.

## Current operations workspaces

### Overview · dashboard schema v5

Aggregate account, activity, device, session and security health. No device identifiers, token hashes or private domain payloads.

### Operations Center · v2

Consolidates bounded attention signals across Coach, Labs, Knowledge, Security, Social moderation/media governance, Delivery/Sync and Privacy. The total is queue/invariant volume only, not severity, health or user scoring. Protected sources are fetched sequentially to avoid refresh-token races.

### Reliability Matrix · v1

Composes the existing privacy-safe admin aggregates into one seven-domain operational matrix with:

- recent observed volume where a seven-day window exists;
- bounded failure, backlog, stale-record and invariant counts;
- latest available domain-owned timestamp;
- links back to the detailed domain workspace.

Reliability does not introduce a synthetic health/SLO/user score and does not infer outage from zero activity. It performs no new backend reads beyond existing admin endpoints and keeps the protected BFF requests serialized to avoid racing refresh-token rotation.

### Users · directory schema v4 + detail schema v3

Directory supports server-side email/display-name search, ordering, bounded pagination and activity filtering before pagination. Filters cover all accounts, active sessions, completed/no completed workouts, Coach usage, Labs documents, non-deleted Social workout posts and Knowledge learning state. Product filters use existence checks only; they do not expose Coach questions/answers, Labs files/results, Social authored content or quiz evidence. Account detail continues to expose bounded identity/session/device metadata and count-only support signals, including exact-version Knowledge read/understood counts.

### Content & Usage · schema v3

Aggregate adoption for custom exercises, training programs, meal templates and saved nutrition-library items, plus the Catalog & Cache snapshot and one bounded catalog-browser page. Browser query parameters are strict and server-side: catalog kind, search text, sort, limit and offset.

### Catalog & Cache

Aggregate exercise/food catalog coverage plus food-cache freshness, verification and provider/confidence distributions. The same workspace now includes a bounded read-only catalog browser:

- Exercises: ID, name, category, muscle group, equipment, movement/type, difficulty, custom flag and update time.
- Foods: ID, name, brand, barcode, serving amount/unit, calories, macro amounts and update time.
- Search is limited to identification fields and pagination is capped at 100 rows per request.

Exercise instructions/tips, food ingredients, metadata JSON, raw provider payloads, image/source payloads, sync authority fields and write controls remain excluded.

### Product Analytics · schema v2

Bounded aggregate adoption and activation across Workouts, Nutrition, Coach, Labs, Social and Knowledge. Knowledge events are exact-version learning-state read records; `understood` changes and quiz selections do not create additional analytics events. The response exposes only 7/30-day event volume, 30-day distinct-account reach, new-account activation and latest qualifying timestamps. Activation is not retention, adherence, quality, health outcome or user scoring.

### Knowledge Operations · schema v2

Canonical publication/evidence/quiz health plus aggregate account learning-state telemetry:

- concepts/articles/versions and review/risk/locale distributions;
- evidence-source and claim/quiz distributions;
- Tier-3 published-without-human-review integrity signal;
- total exact-version learning states and distinct learners;
- read evidence in the last seven days;
- total and seven-day understood evidence;
- latest aggregate learning-state activity timestamp.

Article bodies, claim text, source URLs, quiz options/answer keys/feedback, account identifiers and per-user quiz-item evidence are excluded.

### AI Operations · schema v2

Aggregate Coach run telemetry plus Coach agent-run execution metadata:

- Coach volume/accounts/runtime/status/domain/request-type/failure-code distributions;
- agent-run volume/accounts/status and agent-name distributions;
- count of recent agent runs carrying a policy version;
- latest aggregate Coach/agent timestamps.

Questions, answers, input snapshots, outputs, arbitrary error detail, hidden reasoning, provider payloads and credentials are excluded.

### Labs Operations · schema v2

Aggregate private Labs pipeline telemetry:

- document lifecycle and recent volume;
- processing-job status and kind distributions;
- extraction-draft total and review-state distribution;
- confirmed structured-result count;
- interpretation-run seven-day status/failure distributions, successful latency and latest run timestamp.

Filenames, object keys, uploads, marker/value/reference data, provider/model identifiers, token counts and interpretation content are excluded.

### Social & Moderation · schema v2

Aggregate reports, moderation, restrictions, managed-media lifecycle/review/appeal/cleanup/legal-hold telemetry. Authored Social content, evidence payloads, operator identities and provider/model payloads are excluded.

### Delivery, Notifications & Sync · schema v2

Aggregate push-registration/outbox, sync/conflict and in-app notification lifecycle telemetry. Notification content, push tokens/device IDs/provider IDs and sync/conflict payloads are excluded.

### Privacy & Data Operations · schema v1

Aggregate export, artifact, download-grant, cleanup and deletion-receipt lifecycle health. Account identifiers, object keys, hashes and secret material are excluded.

### Security & Access · dashboard schema v5

Aggregate expired-unrevoked sessions, stale devices and password-reset lifecycle telemetry. Session/password-reset mutations and secret hashes are unavailable.

### System

Bounded backend health/latency, current admin authorization, deployment identity and boolean runtime capabilities. Environment values, operator allowlists, URLs, provider identifiers and credentials are excluded.

## Mutation boundary

The console remains read-only. User/session/password-reset mutation, notification mutation, export/grant cleanup mutation, push retry/token mutation, sync conflict resolution, feature flags, moderation/report/appeal/restriction actions, media review decisions, legal-hold changes, catalog edits, canonical editorial publication and subscription actions require separately reviewed authorization, audit and rollback semantics.

Do not add database-backed admin RBAC/audit or persisted feature-flag authority opportunistically. Those capabilities require an explicit schema/migration and authorization package.

## Validation

From `admin-console/`:

```bash
npm ci
npm run typecheck
npm run build
```

Backend CI also validates the console. Vercel preview availability is external deployment evidence, not source correctness; preview quota exhaustion must not be treated as an application build failure.
