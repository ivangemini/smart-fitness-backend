# Backend API Reference

Updated: 2026-08-24

This is the current source-checked Fastify route inventory. Exact request/response shapes, authentication guards, validation and error codes remain defined in `src/routes/**/*.ts`, route schemas and services.

`tests/documentation-reference.test.ts` compares this inventory with literal Fastify route registrations so added/removed routes cannot silently drift from the reference.

Important current exceptions/boundaries:

- food proxy routes remain under `/foods/*`; they are not silently renamed to `/v1/*`;
- most account-owned `/v1/*` routes require authenticated ownership; inspect the handler for the exact guard;
- `/v1/admin/*` routes require normal authentication plus `ADMIN_CONSOLE_ENABLED=true` and either bootstrap owner authority from the server-only `ADMIN_USER_EMAILS` allowlist or an active persisted admin role. Read-only operational surfaces remain bounded; mutations exist only on explicit permission-gated Administration routes and write durable audit events where implemented;
- Knowledge article/path reader routes require normal authentication and read only service-shared publication-eligible canonical content. P18-E learning-state routes are separately authenticated/account-scoped by the current session and operate only on exact article-version identities; shared reader projections never expose private learning state, and learning-state/quiz projections never expose hidden answer keys or editorial internals;
- human-trainer collaboration is separate from Social follows and AI Coach. C3 exposes explicit invitation/acceptance/revocation relationship state, exact allowlisted read scopes, bounded purpose-specific client evidence and human trainer comments. C4 adds reviewed workout-template metadata proposals with exact target identity/revision and deterministic client preview. C5 adds explicit client-only Apply/Reject outcomes with stale/revocation revalidation, sync-visible mutation audit and no general trainer write authority;
- data-access export preparation routes are only registered when an explicit runtime option is supplied; delivery routes are additionally gated by `DATA_ACCESS_EXPORT_DELIVERY_ENABLED` and a runtime implementation;
- Labs/provider-backed and managed-media capabilities may be registered but fail closed when their provider/runtime dependency is unavailable;
- Coach question answering is authenticated, read-only, provider-backed, and fail-closed when the structured model client is unavailable;
- route presence is not production deployment or provider activation evidence.

## Inventory

<!-- route-inventory:start -->

### Health and global capabilities

- `GET /health`
- `GET /v1/capabilities`

### Authentication, sessions and profile

- `POST /v1/auth/register`
- `POST /v1/auth/login`
- `POST /v1/auth/refresh`
- `POST /v1/auth/forgot-password`
- `POST /v1/auth/reset-password`
- `POST /v1/auth/logout`
- `POST /v1/auth/change-password`
- `DELETE /v1/auth/account`
- `POST /v1/auth/account-deletion/status`
- `GET /v1/auth/me`
- `GET /v1/auth/sessions`
- `DELETE /v1/auth/sessions/:sessionId`
- `POST /v1/auth/sessions/revoke-others`
- `GET /v1/user`
- `PATCH /v1/user`

### Private admin console

- `GET /v1/admin/session`
- `GET /v1/admin/dashboard`
- `GET /v1/admin/users`
- `GET /v1/admin/users/:userId`
- `GET /v1/admin/users/:userId/control`
- `PUT /v1/admin/users/:userId/suspension`
- `POST /v1/admin/users/:userId/sessions/revoke`
- `GET /v1/admin/content`
- `GET /v1/admin/product`
- `GET /v1/admin/knowledge`
- `GET /v1/admin/ai`
- `GET /v1/admin/labs`
- `GET /v1/admin/social`
- `GET /v1/admin/delivery-sync`
- `GET /v1/admin/privacy`
- `GET /v1/admin/capabilities`
- `GET /v1/admin/roles`
- `PUT /v1/admin/roles/:userId`
- `GET /v1/admin/audit`
- `GET /v1/admin/feature-flags`
- `PUT /v1/admin/feature-flags/:key`
- `GET /v1/admin/social/reports`
- `POST /v1/admin/social/reports/:reportId/transition`
- `POST /v1/admin/social/reports/:reportId/restriction`
- `GET /v1/admin/delivery/jobs`
- `POST /v1/admin/delivery/jobs/:jobId/retry`
- `POST /v1/admin/delivery/jobs/:jobId/invalidate-registration`
- `GET /v1/admin/sync/conflicts`
- `POST /v1/admin/sync/conflicts/:conflictId/resolve`
- `GET /v1/admin/privacy/exports`
- `POST /v1/admin/privacy/exports/:artifactReference/revoke`
- `POST /v1/admin/privacy/exports/:artifactReference/schedule-cleanup`
- `GET /v1/admin/privacy/deletions/blocked`
- `POST /v1/admin/privacy/deletions/:requestId/retry-cleanup`
- `GET /v1/admin/knowledge/review-queue`
- `POST /v1/admin/knowledge/versions/:versionId/review`
- `POST /v1/admin/knowledge/versions/:versionId/publish`
- `GET /v1/admin/knowledge/sources`
- `PUT /v1/admin/knowledge/sources/:sourceId/allowlist`

The admin routes reuse normal access-token authentication and fail closed unless `ADMIN_CONSOLE_ENABLED=true`. `ADMIN_USER_EMAILS` is a bootstrap owner/recovery path; persisted roles provide day-to-day RBAC. Read-only operational surfaces expose bounded privacy-safe account/aggregate/system metadata. The explicit Administration write-plane adds permission-gated role management, account suspension/session revocation, feature flags, moderation transitions/restrictions, delivery/sync recovery, Privacy recovery/cleanup and Knowledge editorial actions. Self-role changes, self-suspension and admin self-session revocation are rejected, and lower roles cannot suspend or revoke sessions for another privileged admin account. Implemented mutations use reviewed domain services and durable administrative audit events rather than direct arbitrary database editing.

`GET /v1/admin/audit` requires `admin.audit.read` and keeps the existing bounded audit response shape. Its strict query accepts `limit` (1–100, default 50), `offset` (0–100000, default 0), optional `actorRole` (`owner|admin|moderator|support|editor`), optional `outcome` (`succeeded|rejected|failed`), and optional exact-match `action`, `targetType`, `targetId` and `requestId` filters. String lengths are bounded by the route schema (`action` 160, `targetType` 120, `targetId`/`requestId` 200). Filtering is performed server-side before ordering/pagination; arbitrary metadata search is not exposed.

The admin API does not expose password hashes, refresh-token hashes, provider credentials, raw Labs documents, arbitrary user-authored content payloads, Knowledge answer keys, export object keys/tokens/hashes, push tokens/device identifiers, unrestricted sync payload rewriting, or environment/secrets mutation.

### Food proxy

- `GET /foods/search`
- `GET /foods/autocomplete`
- `POST /foods/barcode/:barcode/custom`
- `GET /foods/barcode/:barcode`
- `GET /foods/:id`

### Knowledge / Learning

- `GET /v1/knowledge/articles`
- `GET /v1/knowledge/articles/:slug`
- `GET /v1/knowledge/paths`
- `GET /v1/knowledge/paths/:slug`
- `GET /v1/knowledge/learning-states`
- `GET /v1/knowledge/article-versions/:articleVersionId/learning-state`
- `POST /v1/knowledge/article-versions/:articleVersionId/learning-state/read`
- `POST /v1/knowledge/article-versions/:articleVersionId/quiz/evaluate`

The article reader routes expose only the latest publication-eligible localized canonical article projection. Draft/review state, human-review flags, source allowlist state, quiz claim links, correct answer keys and editorial diagnostics remain backend-only.

The P18-H path reader routes expose shared human-reviewed curriculum only. Each returned path version is immutable and every required step must still reference the exact currently publication-eligible article version for the path locale; a stale, malformed, withdrawn or superseded required step makes that path fail closed instead of falling back to arbitrary content. Path order is navigation guidance, not mastery access control. The path API stores or returns no account enrollment, path-progress, XP, streak, rank, badge or duplicate completion authority; P18-E exact-version learning state remains the private account learning-evidence authority.

The P18-E learning routes are account-scoped from the authenticated session rather than a client-supplied owner identifier. Learning evidence is bound to an exact article-version UUID. Mark-read is replay-safe/idempotent; quiz evaluation covers the complete eligible canonical quiz bank on the backend, and `understood` is recorded only after a complete correct submission. Stale/unavailable article-version writes fail closed. The response may expose reviewed per-selection correctness/feedback and the resulting private learning-state projection, but never the canonical correct-option key, raw private fitness state or provider payloads. Learning state is not part of revisioned fitness `AppState` sync and does not mutate workouts, nutrition, goals, Labs, recovery or safety.

### Revisioned synchronization

- `POST /v1/sync/push`
- `POST /v1/sync/pull`
- `POST /v1/sync/conflicts/:conflictId/resolve`
- `GET /v1/sync/status`

### AI Coach

- `GET /v1/coach/capabilities`
- `GET /v1/coach/runs`
- `POST /v1/coach/questions`
- `POST /v1/coach/strength/runs`
- `POST /v1/coach/nutrition/runs`
- `POST /v1/coach/safety/runs`
- `POST /v1/coach/combined/runs`
- `POST /v1/coach/runs/:runId/confirm-effective-strength`
- `POST /v1/coach/runs/:runId/confirm-nutrition`
- `POST /v1/coach/runs/:runId/confirm`
- `GET /v1/coach/runs/:runId`

### Human trainer collaboration

- `GET /v1/trainer/capabilities`
- `GET /v1/trainer/relationships`
- `GET /v1/trainer/relationships/:relationshipId/evidence/:scope`
- `GET /v1/trainer/relationships/:relationshipId/comments`
- `GET /v1/trainer/relationships/:relationshipId/proposals`
- `POST /v1/trainer/invitations`
- `POST /v1/trainer/invitations/:relationshipId/accept`
- `POST /v1/trainer/relationships/:relationshipId/comments`
- `POST /v1/trainer/relationships/:relationshipId/proposals`
- `POST /v1/trainer/relationships/:relationshipId/proposals/:proposalId/apply`
- `POST /v1/trainer/relationships/:relationshipId/proposals/:proposalId/reject`
- `POST /v1/trainer/relationships/:relationshipId/proposals/:proposalId/withdraw`
- `POST /v1/trainer/relationships/:relationshipId/revoke`

Relationship authority is explicit and revocable. A client creates an invitation with an exact allowlisted scope set, only the invited trainer may accept it, and either participant may revoke the relationship. C3 evidence reads require the authenticated trainer, an active relationship and the exact granted scope on every request. Returned fitness data is purpose-specific and excludes notes, raw JSON/session data and sync/device internals. Human comments are relationship-scoped server-authoritative content: only the active trainer authors them, both active participants may read them, and retries are idempotent.

C4 proposals are relationship-scoped previews. The first reviewed type is `workout_template_metadata_patch`, limited to bounded metadata fields (`name`, `goal`, `difficulty`, `durationWeeks`, `cadencePerWeek`). Creation requires the active trainer plus the exact `workout_templates` scope; target ownership is derived from the relationship’s client, not supplied ownership data. The backend captures the exact target UUID/revision and a bounded before-snapshot, stores an idempotent allowlisted patch, and revalidates the target on reads so the preview reports `current`, `stale` or `unavailable`. Both active participants may read proposals; only the trainer may withdraw a pending proposal.

C5 keeps mutation authority with the client. Only the active client may Apply or Reject a pending proposal, and the backend revalidates relationship status, exact scope, target ownership and captured target revision inside the mutation transaction. Reject records a terminal outcome without changing the workout template. Apply mutates only the reviewed metadata patch, advances the client sync revision, emits one idempotent server-authored `workout_templates` sync operation and records the applied revision/operation on the proposal. Replays are idempotent, stale targets fail closed, revoked authority blocks both decisions, and terminal outcomes cannot be changed into a different decision.

Revocation immediately blocks protected evidence reads, new comments and proposal operations. No trainer endpoint directly mutates workout, program, progress or recovery state.

### Labs / Analyses

- `GET /v1/labs/capabilities`
- `GET /v1/labs/documents`
- `GET /v1/labs/markers`
- `GET /v1/labs/documents/:documentId/results`
- `POST /v1/labs/documents/uploads`
- `POST /v1/labs/documents/:documentId/upload-complete`
- `GET /v1/labs/documents/:documentId/review`
- `PATCH /v1/labs/documents/:documentId/results/:draftId`
- `POST /v1/labs/documents/:documentId/confirm`
- `GET /v1/labs/markers/:markerId/history`
- `GET /v1/labs/compare`
- `POST /v1/labs/documents/:documentId/interpretation`
- `POST /v1/labs/documents/:documentId/retry`

### Push registrations

- `POST /v1/push/registrations`
- `DELETE /v1/push/registrations/:deviceId`

The registration POST is scoped to the currently authenticated device. Its body carries only `platform`, `provider` and the opaque delivery `token`; device authority comes from the authenticated session/device and a client-selected `deviceId` is rejected. The DELETE path remains owner-scoped registration invalidation.

### Social profiles and graph

- `GET /v1/social/capabilities`
- `GET /v1/social/profile`
- `PUT /v1/social/profile`
- `GET /v1/social/followers`
- `GET /v1/social/following`
- `GET /v1/social/follow-requests/incoming`
- `GET /v1/social/follow-requests/outgoing`
- `GET /v1/social/profiles/:username`
- `POST /v1/social/profiles/:username/follow`
- `DELETE /v1/social/profiles/:username/follow`
- `POST /v1/social/follow-requests/:username/approve`
- `POST /v1/social/follow-requests/:username/reject`
- `POST /v1/social/profiles/:username/block`
- `DELETE /v1/social/profiles/:username/block`
- `GET /v1/social/profile/avatar`
- `PUT /v1/social/profile/avatar`

### Social managed media, notifications and reports

- `POST /v1/social/media/uploads`
- `POST /v1/social/media/assets/:assetId/complete`
- `GET /v1/social/media/assets/:assetId`
- `GET /v1/social/media/assets/:assetId/appeal`
- `POST /v1/social/media/assets/:assetId/appeal`
- `DELETE /v1/social/media/assets/:assetId`
- `GET /v1/social/notifications`
- `PUT /v1/social/notifications/:notificationId/read`
- `POST /v1/social/reports/profiles/:username`
- `POST /v1/social/reports/workout-posts/:postId`
- `POST /v1/social/reports/workout-posts/:postId/comments/:commentId`

### Stories

- `POST /v1/social/stories`
- `GET /v1/social/stories`
- `GET /v1/social/stories/:storyId`
- `GET /v1/social/stories/:storyId/caption`
- `GET /v1/social/stories/:storyId/overlay`
- `GET /v1/social/stories/:storyId/audience`
- `POST /v1/social/stories/:storyId/view`
- `DELETE /v1/social/stories/:storyId`
- `GET /v1/social/stories/close-friends`
- `PUT /v1/social/stories/close-friends/:username`
- `DELETE /v1/social/stories/close-friends/:username`
- `GET /v1/social/stories/:storyId/viewers`
- `POST /v1/social/stories/:storyId/replies`
- `GET /v1/social/stories/:storyId/replies`
- `DELETE /v1/social/stories/replies/:replyId`
- `GET /v1/social/stories/archive`
- `POST /v1/social/stories/highlights`
- `GET /v1/social/stories/highlights`
- `GET /v1/social/stories/highlights/:highlightId`
- `DELETE /v1/social/stories/highlights/:highlightId`
- `PUT /v1/social/stories/highlights/:highlightId/items/:storyId`
- `DELETE /v1/social/stories/highlights/:highlightId/items/:storyId`
- `GET /v1/social/stories/push-preference`
- `PUT /v1/social/stories/push-preference`
- `GET /v1/social/stories/:storyId/like`
- `PUT /v1/social/stories/:storyId/like`
- `DELETE /v1/social/stories/:storyId/like`
- `GET /v1/social/stories/:storyId/like-summary`
- `GET /v1/social/stories/:storyId/reaction`
- `PUT /v1/social/stories/:storyId/reaction`
- `DELETE /v1/social/stories/:storyId/reaction`
- `GET /v1/social/stories/:storyId/reaction-summary`

### Social workout feed

- `POST /v1/social/workout-posts`
- `GET /v1/social/feed`
- `GET /v1/social/workout-posts/:postId`
- `DELETE /v1/social/workout-posts/:postId`
- `GET /v1/social/profiles/:username/workout-posts`
- `GET /v1/social/workout-posts/:postId/reaction`
- `PUT /v1/social/workout-posts/:postId/reaction`
- `DELETE /v1/social/workout-posts/:postId/reaction`
- `GET /v1/social/workout-posts/:postId/comments`
- `POST /v1/social/workout-posts/:postId/comments`
- `DELETE /v1/social/workout-posts/:postId/comments/:commentId`

### Privacy / data access export

- `POST /v1/privacy/data-access/export/prepare`
- `GET /v1/privacy/data-access/export/:artifactReference/status`
- `POST /v1/privacy/data-access/export/:artifactReference/grants`
- `POST /v1/privacy/data-access/export/:artifactReference/download`

<!-- route-inventory:end -->

## Source ownership

- application composition: `src/app/createApp.ts`;
- route registration: `src/routes/**/*.ts`;
- trust-boundary schemas: route-local `schemas.ts`, Zod/Fastify schemas and typed service contracts;
- durable data shape: `src/schema/**/*.ts` and Drizzle migrations;
- complete backend baseline: `docs/project-context.md`.

When changing a route, update source and this reference in the same change. The documentation contract test must stay green.
