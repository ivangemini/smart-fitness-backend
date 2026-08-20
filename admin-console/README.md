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
- a 401 may trigger one bounded refresh-token rotation;
- a 403 clears the web admin session;
- protected multi-source reads are serialized when needed so the single-use refresh token cannot be raced by the console itself;
- backend admin access remains fail-closed unless explicitly enabled.

Runtime activation remains server-only:

```dotenv
ADMIN_CONSOLE_ENABLED=true
ADMIN_USER_EMAILS=owner@example.com
```

`ADMIN_USER_EMAILS` is the initial exact-email allowlist. It is not persisted multi-role RBAC.

## Console environment

```dotenv
ADMIN_BACKEND_BASE_URL=https://api.peptonio.com
```

This variable is server-only. Do not rename it to `NEXT_PUBLIC_*`.

## Current operations workspaces

### Overview · dashboard schema v5

Overview exposes aggregate account, activity, device, session and security health:

- total/new/active accounts;
- completed workouts, food entries, Coach runs, Labs documents and Social posts;
- 14-day UTC registration/product-signal trend;
- device and active-session counts;
- recent session creation/revocation;
- fixed device-platform buckets;
- aggregate session/device/password-reset hygiene under the `security` block.

It does not expose device identifiers, token hashes or user payloads in the aggregate fleet surface.

### Operations Center

Operations Center consolidates bounded attention signals from existing admin DTOs:

- failed Coach runs;
- failed Labs documents/jobs;
- open Social reports and automated-moderation failures;
- review-required media, pending appeals, stale media-processing leases and due/stale media cleanup work;
- due push records, stale push claims and unresolved sync conflicts;
- overdue privacy cleanup operations.

The displayed total is queue volume only. It is not a severity, reliability, health or user score. Protected BFF sources are deliberately fetched sequentially to avoid refresh-token races.

### Users · directory schema v3 + detail schema v2

The directory supports server-side email/display-name search, newest/oldest ordering, bounded pagination and server-side activity filters: all accounts, active session, has completed workouts, and no completed workouts. Filtering happens before `LIMIT/OFFSET`.

Account detail exposes identity metadata, bounded authentication-session/device metadata and count-only support signals for workouts, nutrition, Coach, Labs, Social posts, custom exercises, training programs, meal templates and saved nutrition-library items. It excludes domain payloads, password hashes and refresh-token hashes.

### Content & Usage · schema v2

Content exposes aggregate adoption for account-owned custom exercises, training programs, meal templates and saved nutrition-library items. It also carries the aggregate canonical Catalog & Cache snapshot used by the dedicated Catalog workspace.

### Catalog & Cache

Catalog Operations exposes aggregate exercise-catalog coverage, food-catalog coverage and food-cache freshness/verification/provider-confidence distributions. It never returns exercise/food names, instructions, ingredients, barcodes, brands, provider source IDs, raw provider payloads, image URLs or nutrient JSON. Catalog writes remain unavailable.

### Product Analytics · schema v1

Product Analytics exposes bounded aggregate adoption and activation across Workouts, Nutrition, Coach, Labs and Social: 7/30-day event volume, distinct-account reach, 30-day new-account activation and latest qualifying activity. Activation is not retention, adherence, quality, health outcome or user scoring.

### Knowledge Operations · schema v1

Knowledge Operations exposes aggregate canonical-content health: concepts, article format/risk, publication/review/locale state, source allowlisting, claim evidence state and quiz review state. Article bodies, claim text, source URLs, quiz answers and per-user learning state are outside this DTO.

### AI Operations · schema v1

AI Operations aggregates Coach execution metadata only: volume, distinct accounts, completion duration, status/domain/request-type distributions and bounded failure codes. Questions, answers, context snapshots, hidden reasoning, provider payloads and credentials are excluded.

### Labs Operations · schema v1

Labs Operations exposes document/job lifecycle counts and latest document time. Filenames, object keys, uploads, extraction drafts, markers, values, reference intervals and interpretations are excluded.

### Social & Moderation · schema v2

Social schema v2 combines report/automated-moderation telemetry with media governance:

- report volume/status/reason/target distributions;
- moderation-action volume and active restrictions;
- automated moderation volume, accounts, latency, decisions, terminal states, surfaces and bounded failure codes;
- media lifecycle state, review-required/failed/stale-processing counts;
- appeal volume, pending/status/reason distributions;
- manual-review action and evidence-export counts;
- media cleanup due/stale counts, lifecycle/target/event distributions;
- active legal-hold count and holds expiring within seven days.

The DTO excludes media object keys, hashes, classifier/OCR payloads, provider/model identifiers, user appeal statements, operator identities, evidence-export contents, legal-hold reason codes, report snapshots and user-authored Social content. The workspace remains read-only.

### Delivery & Sync · schema v1

Delivery & Sync exposes aggregate push-registration/outbox health plus revisioned-sync/conflict health. Push content/tokens, device IDs, provider message IDs, sync payload/error JSON and conflict payloads are excluded.

### Privacy & Data Operations · schema v1

Privacy exposes aggregate export, artifact, download-grant, cleanup and deletion-receipt lifecycle health. Account identifiers, object keys, hashes, secret hashes and raw cleanup errors are excluded.

### Security & Access · dashboard schema v5

Security reads the same `/v1/admin/dashboard` snapshot rather than adding another admin-authenticated endpoint. The `security` block contains aggregate lifecycle telemetry only:

- expired non-deleted sessions that were never explicitly revoked;
- non-deleted devices not seen for 30 days;
- password-reset tokens created and consumed over 7 days;
- currently active reset-token count and distinct-account count;
- expired unused reset-token count;
- latest reset-request creation timestamp.

The dedicated Security workspace combines those values with existing active/new/revoked session totals and device-platform distribution. It never returns password hashes, reset-token hashes, refresh-token hashes, session IDs, device IDs/names, email addresses or reset recipients. Session revocation and password-reset mutation are not exposed.

### System

System performs bounded checks for backend health/latency, current admin authorization, deployment identity and boolean runtime capabilities. Environment values, operator allowlists, provider identifiers, URLs, API keys and credentials are excluded.

## Mutation boundary

The console remains read-only. User/session mutation, password-reset mutation, export/grant cleanup mutation, push retry/token mutation, sync conflict resolution, feature flags, moderation/report/appeal/restriction actions, media review decisions, legal-hold changes, catalog edits, canonical editorial publication, notification operations and subscription actions require separately reviewed permissions and durable audit/rollback semantics.

Do not add a database-backed admin audit table or persisted feature-flag authority opportunistically. Those capabilities require an explicit migration, ownership, authorization and rollback package.

## Validation

From `admin-console/`:

```bash
npm install
npm run typecheck
npm run build
```

The permanent Backend CI also runs console typecheck/build. Vercel creates preview deployments for admin branches before production cutover.
