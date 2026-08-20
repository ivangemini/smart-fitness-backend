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

Overview exposes aggregate account, activity, device, session and security health: total/new/active accounts, core product activity, a 14-day trend, device/session counts, platform buckets and a bounded `security` block. It does not expose device identifiers, token hashes or user payloads.

### Operations Center

Operations Center consolidates bounded attention signals from Coach, Labs, Social moderation/media governance, push delivery, sync conflicts and privacy cleanup. The displayed total is queue volume only, not severity or user scoring. Protected BFF sources are fetched sequentially to avoid refresh-token races.

### Users · directory schema v3 + detail schema v2

The directory supports server-side email/display-name search, newest/oldest ordering, bounded pagination and activity filters for all accounts, active sessions, completed workouts and no completed workouts. Filtering happens before `LIMIT/OFFSET`.

Account detail exposes bounded identity/session/device metadata and count-only support signals across product domains. Domain payloads, password hashes and refresh-token hashes are excluded.

### Content & Usage · schema v2

Content exposes aggregate adoption for account-owned custom exercises, training programs, meal templates and saved nutrition-library items. It also carries the canonical Catalog & Cache snapshot.

### Catalog & Cache

Catalog Operations exposes aggregate exercise/food catalog coverage plus food-cache freshness, verification and provider/confidence distributions. Exercise/food names, instructions, ingredients, barcodes, brands, provider source IDs, raw provider payloads, image URLs and nutrient JSON are excluded. Catalog writes remain unavailable.

### Product Analytics · schema v1

Product Analytics exposes bounded aggregate adoption and activation across Workouts, Nutrition, Coach, Labs and Social: 7/30-day event volume, distinct-account reach, 30-day new-account activation and latest qualifying activity. Activation is not retention, adherence, quality, health outcome or user scoring.

### Knowledge Operations · schema v1

Knowledge Operations exposes aggregate canonical-content health. Article bodies, claim text, source URLs, quiz answers and per-user learning state are outside this DTO.

### AI Operations · schema v1

AI Operations aggregates Coach execution volume, distinct accounts, duration, status/domain/request-type distributions and bounded failure codes. Questions, answers, context snapshots, hidden reasoning, provider payloads and credentials are excluded.

### Labs Operations · schema v1

Labs Operations exposes document/job lifecycle counts and latest document time. Filenames, object keys, uploads, extraction drafts, markers, values, reference intervals and interpretations are excluded.

### Social & Moderation · schema v2

Social combines report/automated-moderation telemetry with media governance:

- report volume/status/reason/target distributions;
- moderation-action volume and active restrictions;
- automated moderation volume, accounts, latency, decisions, terminal states, surfaces and bounded failure codes;
- media lifecycle state, review-required/failed/stale-processing counts;
- appeal volume, pending/status/reason distributions;
- manual-review action and evidence-export counts;
- media cleanup due/stale counts, lifecycle/target/event distributions;
- active legal holds and holds expiring within seven days.

Media object keys, hashes, classifier/OCR payloads, provider/model identifiers, appeal statements, operator identities, evidence contents, legal-hold reasons, report snapshots and user-authored Social content are excluded.

### Delivery, Notifications & Sync · schema v2

Delivery schema v2 composes push/sync telemetry with aggregate in-app Social notification lifecycle data:

- active push registration count, distinct accounts, platform/provider distributions;
- push outbox created/delivered/terminal counts, due work, stale claims, lifecycle and bounded failure-code distributions;
- sync volume/applied/error counts and bounded status distribution;
- unresolved/recent/resolved conflicts and bounded conflict status/type distributions;
- total and 7-day in-app notification volume;
- distinct notification recipients over 7 days;
- notification read events over 7 days and current unread count;
- notification type distribution over 7 days and aggregate unread type distribution;
- latest in-app notification creation timestamp.

The DTO excludes notification recipient/actor IDs, post/comment/story IDs, dedupe keys, push content/tokens/device IDs, provider message IDs, sync payload/error JSON and conflict payloads. Send, retry and mark-read mutations are unavailable.

### Privacy & Data Operations · schema v1

Privacy exposes aggregate export, artifact, download-grant, cleanup and deletion-receipt lifecycle health. Account identifiers, object keys, hashes, secret hashes and raw cleanup errors are excluded.

### Security & Access · dashboard schema v5

Security reads the existing dashboard snapshot and exposes aggregate expired-unrevoked sessions, stale devices and password-reset lifecycle telemetry. Password/reset/refresh hashes, session/device IDs, email addresses and reset recipients are excluded. Session revocation and password-reset mutation are unavailable.

### System

System performs bounded checks for backend health/latency, current admin authorization, deployment identity and boolean runtime capabilities. Environment values, operator allowlists, provider identifiers, URLs, API keys and credentials are excluded.

## Mutation boundary

The console remains read-only. User/session/password-reset mutation, notification send/read mutation, export/grant cleanup mutation, push retry/token mutation, sync conflict resolution, feature flags, moderation/report/appeal/restriction actions, media review decisions, legal-hold changes, catalog edits, canonical editorial publication and subscription actions require separately reviewed permissions and durable audit/rollback semantics.

Do not add a database-backed admin audit table or persisted feature-flag authority opportunistically. Those capabilities require an explicit migration, ownership, authorization and rollback package.

## Validation

From `admin-console/`:

```bash
npm ci
npm run typecheck
npm run build
```

The permanent Backend CI also runs console typecheck/build. Vercel creates preview deployments for admin branches before production cutover.
