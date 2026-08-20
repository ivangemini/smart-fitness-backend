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

### Overview · dashboard schema v4

Overview exposes aggregate account, activity, device and session health:

- total/new/active accounts;
- completed workouts, food entries, Coach runs, Labs documents and Social posts;
- 14-day UTC registration/product-signal trend;
- device and active-session counts;
- recent session creation/revocation;
- fixed device-platform buckets.

It does not expose device identifiers or user payloads in the aggregate fleet surface.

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

The directory supports server-side email/display-name search, newest/oldest ordering, bounded pagination and server-side activity filters:

- all non-deleted accounts;
- active session;
- has completed workouts;
- no completed workouts.

Filtering happens before `LIMIT/OFFSET`, so totals and pagination describe the complete filtered population.

Account detail exposes identity metadata, bounded authentication-session/device metadata and count-only support signals for workouts, nutrition, Coach, Labs, Social posts, custom exercises, training programs, meal templates and saved nutrition-library items. It excludes domain payloads, password hashes and refresh-token hashes.

### Content & Usage · schema v2

Content exposes aggregate adoption for account-owned records:

- custom exercises;
- training programs and active-program count;
- meal templates;
- saved nutrition-library items and kind distribution.

It also carries the aggregate canonical Catalog & Cache snapshot used by the dedicated Catalog workspace.

### Catalog & Cache

Catalog Operations exposes aggregate health only:

- exercise-catalog total/custom counts and category, muscle-group and instruction coverage;
- food-catalog total, barcode coverage and branded-record count;
- food-cache total, verified records, records stale beyond 30 days, latest update time, provider distribution and confidence distribution.

It never returns exercise/food names, instructions, ingredients, barcodes, brands, provider source IDs, raw provider payloads, image URLs or nutrient JSON. Catalog writes remain unavailable.

### Product Analytics · schema v1

Product Analytics exposes bounded aggregate adoption and activation signals across Workouts, Nutrition, Coach, Labs and Social:

- event volume over 7/30 days;
- distinct-account reach over 30 days;
- new-account activation over 30 days;
- latest qualifying activity timestamp.

Activation is an operational adoption signal only, not retention, adherence, quality, health outcome or user scoring.

### Knowledge Operations · schema v1

Knowledge Operations exposes aggregate health for canonical educational content:

- concepts/categories;
- article format/risk distributions;
- publication/review/locale state;
- source allowlisting and source type;
- claim review/evidence strength;
- quiz review/question type;
- published Tier-3 versions missing the required human-review marker.

Article bodies, claim text, source URLs, quiz answers and per-user learning state are outside this admin DTO.

### AI Operations · schema v1

AI Operations aggregates Coach execution metadata only: volume, distinct accounts, completion duration, status/domain/request-type distributions and bounded failure codes. Questions, answers, context snapshots, hidden reasoning, provider payloads and credentials are excluded.

### Labs Operations · schema v1

Labs Operations exposes document/job lifecycle counts and latest document time. Filenames, object keys, uploads, extraction drafts, markers, values, reference intervals and interpretations are excluded.

### Social & Moderation · schema v2

Social schema v2 combines the existing report/moderation surface with media governance.

Report and automated-moderation telemetry includes:

- report volume/status/reason/target distributions;
- moderation-action volume;
- active restrictions;
- automated moderation volume, distinct accounts, latency, decisions, terminal states, surfaces and bounded failure codes.

Media governance adds:

- media-asset lifecycle state, review-required count, failed count and stale processing leases;
- appeal volume, pending count, status and aggregate reason distribution;
- manual-review action counts and evidence-export volume;
- media cleanup due/stale counts, lifecycle/target distributions and recent event types;
- active legal-hold count and holds expiring within seven days.

The DTO excludes media object keys, hashes, classifier/OCR payloads, provider/model identifiers, user appeal statements, operator identities, evidence-export contents, legal-hold reason codes, report snapshots and user-authored Social content. The workspace remains read-only.

### Delivery & Sync · schema v1

Delivery & Sync exposes aggregate push-registration/outbox health plus revisioned-sync/conflict health. Push content/tokens, device IDs, provider message IDs, sync payload/error JSON and conflict payloads are excluded.

### Privacy & Data Operations · schema v1

Privacy exposes aggregate export, artifact, download-grant, cleanup and deletion-receipt lifecycle health. Account identifiers, object keys, hashes, secret hashes and raw cleanup errors are excluded.

### System

System performs bounded checks for backend health/latency, current admin authorization, deployment identity and boolean runtime capabilities. Environment values, operator allowlists, provider identifiers, URLs, API keys and credentials are excluded.

## Mutation boundary

The console remains read-only. User/session mutation, export/grant cleanup mutation, push retry/token mutation, sync conflict resolution, feature flags, moderation/report/appeal/restriction actions, media review decisions, legal-hold changes, catalog edits, canonical editorial publication, notification operations and subscription actions require separately reviewed permissions and durable audit/rollback semantics.

Do not add a database-backed admin audit table or persisted feature-flag authority opportunistically. Those capabilities require an explicit migration, ownership, authorization and rollback package.

## Validation

From `admin-console/`:

```bash
npm install
npm run typecheck
npm run build
```

The permanent Backend CI also runs console typecheck/build. Vercel creates preview deployments for admin branches before production cutover.
