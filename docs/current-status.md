# Smart Fitness Backend Current Status

Updated: 2026-08-13

## Verified repository baseline

- Backend repo: `ivangemini/smart-fitness-backend`.
- Stories S9-F baseline on `main`: PR #228, merge `e23fd62c31c3067c96898138efa2bbf60f2b1d0a`.
- Stories S10 backend implementation is carried by PR #229. Git history is authoritative for whether that PR is still open or has merged; do not infer current merge state from this prose alone.
- Routine backend validation uses the repo-scoped Hermes runner through `[self-hosted, linux, x64, hermes-backend-ci]`.
- Backend issue #217 remains closed.
- Repository history, source, migrations and tests override stale prose.

No source or CI completion here authorizes backend deployment, production migration execution, provider/environment activation, credentials, production object operations, cleanup scheduling, route activation, mobile OTA/EAS/native release work, or production activation.

## Stories S10 backend authority

S10-A through S10-E are implemented as server-authoritative Social state. Stories remain outside private revisioned `AppState` synchronization.

### S10-A — owner Story viewers

- Story-view identity comes from authoritative `social_story_views` records.
- Only the Story owner may list viewer identities.
- Owner self-views are excluded.
- Block and moderation restrictions filter returned identities.
- This does not expose S9 Like/Reaction actor identities; those surfaces remain aggregate/private according to their existing contracts.

### S10-B — Close Friends and audience

- Exact Story audience values are `following` and `close_friends`.
- Omitted audience remains backward-compatible and defaults to `following`.
- Close Friends membership is owner-managed and requires the member to currently follow the owner.
- Database authority binds membership to the corresponding follow edge; unfollow removes the invalid membership.
- Block cleanup removes Close Friends state in both directions.
- Re-following does not resurrect a removed membership.
- Story visibility remains server-authoritative and fail-closed under follow, audience, block, moderation, expiry and deletion rules.

### S10-C — bounded moderated Story replies

- Only a non-owner with current read access to an active Story may reply.
- Reply body is trimmed and bounded to 1–1,000 characters.
- Reply creation is idempotent by author + Story + idempotency key; changed-body reuse is rejected.
- `story_reply` uses the existing Social text-moderation boundary.
- Moderation `review_required`, rejection, or provider unavailability fails closed and creates neither reply nor notification.
- Story visibility is checked before reply text is sent to the moderation provider.
- Story authority is checked again inside the write transaction after moderation, preventing expiry/deletion/block/audience races from persisting a stale reply.
- `story_reply` may create the bounded in-app Social notification target. This is not external push delivery.
- Replies remain Story-scoped interaction data; S10 does not introduce DMs, threaded chat or a general inbox.

### Story content moderation boundary

Published Story content reuses the reviewed Social safety pipeline rather than introducing a second moderation system.

- `story_image` must reach the managed-media `approved` state before Story attachment.
- Story caption uses `story_caption` text moderation.
- Bounded overlay text uses `story_overlay_text` moderation.
- Replies use `story_reply` moderation.
- Text policy covers sexual content, minor safety, violence, hate, harassment, self-harm, personal-data exposure, scam/spam and dangerous fitness/medical instructions.
- Managed image moderation covers sexual/nudity/minor-safety, violence, hate-symbol, self-harm, personal-data and scam/spam classes, with OCR entering the reviewed text-moderation path.
- S10 Highlight titles remain owner-only metadata and are not sent to an external moderation provider. A future public Highlight surface would require a separately reviewed moderation/publication contract.

### S10-D — provider-neutral push preference seam

- `social_story_push_preferences` persists only requested preference state.
- Source contract reports `deliveryProviderAvailable=false` and `effectiveEnabled=false`.
- No APNs/FCM token lifecycle, provider credential, native permission, delivery worker or external push channel is activated by S10.
- `requestedEnabled=true` must never be represented as proof that push delivery is live.

### S10-E — owner Archive and Highlights

- Expired Stories leave the active feed and may be archived for their owner.
- Expiry clears ephemeral likes, reactions, replies and Story notifications according to lifecycle policy.
- Archive/Highlights do not make an expired Story readable through the active Following/Close Friends Story API.
- Already-approved managed Story media remains available to Archive/Highlights after ordinary Story expiry.
- The general media-retention cleanup may remove private origins for approved assets, but public delivery derivatives are removed only after the asset transitions to `deleted`.
- Explicit Story deletion still follows managed-media deletion cleanup and removes Highlight item references.
- Highlights and membership/order are owner-managed server state.

## S10 schema and migration

Migration `0049_social_stories_s10.sql` adds the reviewed S10 relational authority, including:

- Story `audience` and `archived_at` lifecycle state;
- `social_story_close_friends`;
- `social_story_replies`;
- `social_story_highlights`;
- `social_story_highlight_items`;
- `social_story_push_preferences`;
- `story_reply` notification/moderation schema support;
- follow-edge cleanup required by Close Friends authority.

The migration is a source artifact only. **No production migration execution is claimed or authorized.**

## Privacy / data-access export

S10 preserves the complete Social export's identity-minimizing projection:

- authored Stories may export caption, overlay, audience, creation/expiry/archive timestamps but not managed-media IDs, idempotency keys or deleted-row internals;
- owner-managed Close Friends export only membership creation timestamps, not member identity;
- authored Story replies export only the requester's reply body and creation timestamp, not target Story/author identity or idempotency keys;
- Highlights export owner title/timestamps;
- Highlight membership exports position/add timestamp without internal Story/Highlight IDs or representations;
- Story push preference exports requested state, constant `effectiveEnabled=false`, and update timestamp without tokens/provider/delivery metadata;
- received Social notification metadata remains permanently excluded from the owner export.

The Social export audit registry must cover every registered Social candidate table exactly once. Dedicated S10 regression coverage locks these privacy boundaries.

## Validation contract

A merge-ready S10 backend head requires all three exact-head workflows:

1. Backend CI — lint, Prettier, TypeScript build, configuration guard tests and full regression suite.
2. Backend PostgreSQL CI — migration application/idempotency, migrated schema, Social API/PostgreSQL behavior and sync correctness.
3. Account Deletion Receipt CI — receipt migration/runtime/purge and account-deletion integrity.

CI/source completion is not deployed-environment, native-device, provider or release evidence.

## Remaining authorization gates

After S10 source/CI completion, remaining Stories work is gated or separately prioritized:

1. backend deployment and production execution of migration `0049` only on direct authorization;
2. deployed provider/storage/moderation/runtime evidence only on direct authorization;
3. real APNs/FCM or another push provider requires a separate provider/native/privacy/credential/retry contract;
4. physical-device/standalone mobile evidence requires explicit native/runtime authorization;
5. video Stories, richer composition, DMs/threaded chat, public Highlights, ranking/analytics and advanced media remain outside S10;
6. native Steps/health activity remains blocked on a reviewed provider/dependency/permission contract;
7. Coach product/material expansion remains deferred until explicit reprioritization.

## Safety / activation boundary

Do not perform or claim backend deployment, staging/provider activation, production migration execution, worker scheduling, destructive cleanup, credential changes, DNS changes, production data access, OTA/EAS publication, native build/install, push-provider activation or production activation unless explicitly requested. Do not infer release readiness from CI alone.
