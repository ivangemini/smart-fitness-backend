# Peptonio Admin Console

Private web operations console for Smart Fitness / Peptonio.

## Deployment

- production hostname: `admin.peptonio.com`;
- backend authority: `https://api.peptonio.com`;
- hosting: standalone Vercel project with `admin-console` as Root Directory;
- the mobile application remains independent and never bundles this package.

## Security model

The browser talks only to the Next.js BFF. The BFF calls the production backend server-to-server.

- backend access and refresh tokens are stored only in `HttpOnly` cookies;
- production cookies are `Secure` and `SameSite=Strict`;
- tokens are never stored in `localStorage` or exposed through `NEXT_PUBLIC_*` variables;
- login is accepted only after `/v1/admin/session` confirms backend admin authorization and its bounded response schema validates;
- every `/v1/admin/*` request repeats ordinary authentication plus the server-side admin gate;
- a 401 triggers one bounded refresh-token rotation through the normal backend flow;
- a 403 clears the web admin session;
- sign-out first attempts backend session revocation and, when the access token has expired, may use the single-use refresh token once to obtain an access token solely for revocation before deleting local cookies;
- credential failures, backend rate limits and upstream/auth-boundary failures remain distinct BFF outcomes so an outage is not misreported as a wrong password;
- backend admin access remains fail-closed unless explicitly enabled.

Runtime activation remains server-only:

```dotenv
ADMIN_CONSOLE_ENABLED=true
ADMIN_USER_EMAILS=owner@example.com
```

`ADMIN_USER_EMAILS` is the initial exact-email operator allowlist. It is not a substitute for persisted multi-role RBAC.

## Console environment

```dotenv
ADMIN_BACKEND_BASE_URL=https://api.peptonio.com
```

This variable is server-only. Do not rename it to `NEXT_PUBLIC_*`.

## Current operations workspaces

### Overview · dashboard schema v4

The Overview shows server-authoritative aggregate counts only:

- total accounts;
- new accounts over 7 and 30 days;
- currently active accounts based on valid non-revoked sessions;
- completed workouts over 7 days;
- food entries over 7 days;
- Coach runs over 7 days;
- Labs documents created over 7 days;
- non-deleted Social workout posts over 7 days;
- a 14-day UTC daily trend for registrations and aggregate product-signal volume;
- non-deleted device count;
- devices seen over 7 days and distinct accounts represented by those devices;
- active session count;
- sessions created and revoked over 7 days;
- device platform distribution collapsed to the fixed buckets `ios`, `android`, `web-admin`, and `other`.

The client-fleet surface never returns device names, device IDs or app-version strings. Unknown platform strings are not returned verbatim; they collapse to `other`.

The combined product-signal series is an operations-volume indicator, not an engagement, adherence, quality or health score.

### Operations Center

Operations Center consolidates existing privacy-safe admin DTOs into one read-only attention queue:

- failed Coach runs over 7 days;
- failed Labs documents and processing jobs;
- received/reviewing Social reports and bounded moderation failures;
- push records due now, expired push claim leases and unresolved sync conflicts;
- overdue non-completed privacy cleanup operations.

The displayed total is only the sum of those bounded queue/failure counts. It is not a severity, reliability, health or user score. Each signal links back to its detailed operations workspace rather than exposing underlying user payloads.

Operations Center intentionally reads its five protected BFF sources in a fixed sequence instead of in parallel. If an access token expires, this prevents multiple simultaneous 401 responses from racing the single-use refresh-token rotation.

### Users · directory schema v3 + detail schema v2

The Users directory supports bounded server-side search by email or display name, server-side newest/oldest ordering, bounded pagination and one server-side activity filter:

- all non-deleted accounts;
- accounts with at least one currently valid non-revoked session;
- accounts with at least one non-deleted completed workout;
- accounts with no non-deleted completed workouts.

The filter is evaluated before `LIMIT/OFFSET`, so totals and pagination represent the complete filtered population rather than a client-side subset of the current page. Directory rows still return only account identity/display fields, active-session count/latest active-session creation time and completed-workout count/latest completion time.

Account detail v2 keeps the existing bounded lifetime workout, nutrition and Coach counts plus the latest 20 non-deleted authentication sessions joined to limited device metadata. It additionally exposes count-only support signals for Labs document records, non-deleted Social workout posts, custom exercises, training programs, meal templates and saved nutrition-library items.

The support summary never returns workout details, food content, custom record names/descriptions, training-program payloads, meal-template contents, Labs files/results, Social post content or Coach request/result payloads. It also never returns password hashes or refresh-token hashes.

### Content & Usage · schema v1

This workspace exposes aggregate adoption for account-owned product content:

- custom exercise record count + distinct accounts;
- training program count, active count + distinct accounts;
- meal-template count + distinct accounts;
- nutrition-library saved-record count + distinct accounts + aggregate kind distribution.

These are private account-owned synchronization records, so the admin workspace deliberately does **not** expose their names, descriptions, JSON payloads or cross-account editing controls.

### Product Analytics · schema v1

Product Analytics exposes bounded aggregate adoption and activation signals across Workouts, Nutrition, Coach, Labs and Social:

- total new accounts created over the last 30 days;
- per-domain recorded event volume over 7 and 30 days;
- per-domain distinct-account reach over 30 days;
- per-domain new-account activation count, defined as an account created in the last 30 days that recorded at least one qualifying domain event after account creation;
- latest qualifying activity timestamp for each domain.

Workout activity counts only non-deleted completed sessions. Nutrition counts only non-deleted food entries. Social counts only non-deleted workout posts. The API never returns the underlying workout, nutrition, Coach, Labs or Social payloads and does not expose per-account behavioral profiles.

Activation is an operational adoption signal only. It is not retention, adherence, workout quality, nutrition quality, health outcome, Coach usefulness, Labs status or a user score.

### Knowledge Operations · schema v1

Knowledge Operations exposes aggregate health for service-shared canonical educational content:

- concepts and category distribution;
- articles with category, format and risk-tier distributions;
- article-version publication, locale and review-state aggregates;
- evidence source totals/allowlist count and source-type distribution;
- claim review-state/evidence-strength distributions;
- quiz review-state/question-type distributions;
- a deterministic integrity count for published Tier-3 article versions that are not marked human-reviewed.

The workspace never returns article titles/bodies, claim text, source titles/URLs/DOIs, provider metadata, quiz questions/options, correct answer keys or per-option feedback. A non-zero Tier-3 integrity count is an attention signal only; this console cannot approve, reject, repair or publish canonical content.

### AI Operations · schema v1

AI Operations aggregates Coach execution metadata only:

- total runs and distinct requesting accounts over 7 days;
- latest run timestamp;
- successful-run average started-to-completed duration;
- status distribution;
- Coach domain distribution;
- request-type distribution;
- bounded failure-code distribution.

The failure surface accepts only a bounded safe `code` token of up to 64 characters using letters, digits, `_`, `.`, `:`, or `-`. Missing or malformed values collapse to `unknown`; error messages/details are never returned. User questions, request data, context snapshots, generated answers, hidden model reasoning, provider payloads and credentials stay outside the admin DTO.

Provider token/cost analytics are intentionally absent until the canonical backend persists reviewed provider-usage metadata. The admin UI must not invent costs from request counts.

### Labs Operations · schema v1

Labs Operations shows pipeline-level aggregate state only:

- total Labs document records;
- documents created over 7 days;
- document status distribution;
- processing-job status distribution;
- latest document record timestamp.

It excludes filenames, object keys, raw uploads, extraction drafts, marker names/values/reference intervals and interpretations.

### Social & Moderation · schema v1

Social & Moderation exposes trust-and-safety queue health without exposing reported content or evidence:

- report totals, recent volume, status, reason and target-type distributions;
- moderation-action totals and action distribution;
- active moderation restrictions and aggregate target-type distribution;
- automated text/media moderation volume, distinct accounts, average latency, decisions, terminal states, surfaces and bounded failure-code distribution over 7 days.

The response excludes reporter/target account identifiers, report evidence snapshots, user-authored text, submission keys, content hashes, provider/model identifiers and moderator operator identities. The workspace has no report-resolution, restriction, restore, appeal or moderation-policy write controls.

### Delivery & Sync · schema v1

Delivery & Sync exposes reliability signals for push delivery and revisioned synchronization:

- active push registration count, distinct accounts, platform and provider distributions;
- push-outbox lifecycle state, recent created/delivered/terminal volume, due work and expired claim leases;
- bounded recent push failure-code distribution;
- recent sync-operation volume, applied operations, operations carrying error state and bounded status distribution;
- unresolved/recent/resolved conflict counts plus bounded conflict status/type distributions.

The response excludes push notification title/body/destination, provider message identifiers, push tokens, device IDs, idempotency keys, sync payload/error JSON, entity identifiers, conflict payloads/revisions/reasons and resolution request material. The workspace provides no delivery retry, token invalidation or conflict-resolution mutation controls.

### Privacy & Data Operations · schema v1

Privacy & Data Operations exposes aggregate account-lifecycle health only:

- total/recent data-access export requests and latest request timestamp;
- export-artifact lifecycle and bounded failure-code distributions;
- active unrevoked/unexpired download-grant count;
- cleanup-operation statuses plus overdue non-completed operations;
- account-deletion request/recent-completion counts, statuses and bounded blocker-code distribution.

It deliberately excludes account identifiers, request references, requested surfaces, fingerprints, object keys, filenames, artifact hashes, download-token hashes, deletion status-secret hashes and raw cleanup error detail. It provides no deletion, grant, artifact or cleanup mutation controls.

### System

System performs bounded server-side checks for:

- production backend `/health` response and latency;
- current admin authorization/session;
- deployment environment;
- Vercel Git ref and commit identity for the currently rendered web build;
- selected runtime capabilities through `/v1/admin/capabilities`.

The capability response is admin-only and intentionally boolean-only. It reports:

- Admin console enabled;
- food cache enabled;
- Coach model enabled;
- Labs interpretation enabled;
- Social moderation enforcement enabled;
- data-export delivery enabled.

It does **not** expose raw environment values, operator allowlists, provider/model identifiers, URLs, API keys, credentials or secret presence metadata.

System keeps health/deployment visibility independent from admin authorization. The two admin-protected probes are deliberately serialized as `session → capabilities`, so an expired access token can rotate its single-use refresh token and apply the new HttpOnly cookies before the second protected request starts. This avoids a client-induced refresh CAS race while preserving fail-closed 401/403 behavior.

Git build identity is operational metadata used to diagnose frontend/backend version skew. The System surface never returns environment-variable values, database connection strings, tokens, provider credentials or the configured backend secret material.

## Mutation boundary

The console remains read-only. User suspension/deletion, session revocation, export/grant/cleanup mutation, push retry/token mutation, sync conflict resolution, feature-flag writes, moderation/report/restriction actions, canonical editorial approval/publication, source allowlisting, notification operations and subscription actions require separately reviewed permissions and durable audit semantics before they may be exposed remotely.

Do not add a database-backed admin audit table or persisted feature-flag authority opportunistically. Those capabilities need an explicit migration, ownership, authorization and rollback package.

## Validation

From `admin-console/`:

```bash
npm install
npm run typecheck
npm run build
```

The permanent Backend CI also runs the console typecheck and production Next.js build. Vercel creates a preview deployment for the admin branch before production cutover.
