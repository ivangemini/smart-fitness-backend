# Latest Handoff

Updated: 2026-08-13

## Checkpoint

- Backend repo: `ivangemini/smart-fitness-backend`.
- Stories S9-F baseline on `main`: PR #228, merge `e23fd62c31c3067c96898138efa2bbf60f2b1d0a`.
- Stories S10 backend implementation is carried by PR #229. Git history is authoritative for whether #229 is still open or has merged.
- S10-A through S10-E are implemented as server-authoritative Social state; they do not enter private revisioned `AppState` sync.
- Routine backend CI remains on `[self-hosted, linux, x64, hermes-backend-ci]`; mobile CI remains separately registered on `[self-hosted, linux, x64, hermes-mobile-ci]`.
- Git history, exact source, migrations and tests override stale handoff prose.

No deployment, production migration execution, provider/environment activation, credentials, real production object operations, worker scheduling, route activation, OTA/EAS/native release work, push-provider activation, or production activation was performed by S10 source work.

## S10 backend continuation contract

### S10-A — viewers

- Owner-only Story viewer identities come from authoritative Story views.
- Non-owners receive no viewer list.
- Self identity is excluded and block/moderation restrictions are applied.
- Like/Reaction identity privacy remains unchanged.

### S10-B — Close Friends / audience

- Audience is exactly `following | close_friends`; omitted create audience defaults to `following` for rollout compatibility.
- A Close Friends member must currently follow the Story owner.
- Database authority ties membership to that follow edge.
- Unfollow removes the invalid membership; block cleanup removes membership in both directions; re-follow does not resurrect it.
- Feed/read authority remains server-side and fail-closed.

### S10-C — replies and moderation

- Replies are non-owner, active-readable-Story interactions bounded to 1–1,000 characters.
- Idempotency is author + Story + key, with changed-content reuse rejected.
- `story_reply` uses the reviewed Social text moderation boundary.
- Reject/review/provider-unavailable outcomes create no reply or notification.
- Access is checked before provider submission and revalidated inside the write transaction after moderation to close expiry/deletion/block/audience TOCTOU races.
- A successful reply may create one bounded in-app `story_reply` notification to the Story owner.
- Replies are not DMs or threaded chat.

Story publication moderation remains unified with existing Social safety:

- image attachment requires an approved managed `story_image`;
- caption uses `story_caption`;
- overlay uses `story_overlay_text`;
- reply uses `story_reply`;
- dangerous fitness/medical text is part of the moderation policy and has explicit S10 regression coverage.

### S10-D — push seam

- Push preference persistence exists, but delivery is deliberately unavailable: `deliveryProviderAvailable=false`, `effectiveEnabled=false`.
- No APNs/FCM token, provider credential, native permission or delivery worker is activated.

### S10-E — Archive / Highlights

- Story expiry removes the Story from the active surface and archives owner state.
- Ephemeral likes/reactions/replies/notifications are cleared on expiry.
- Approved managed media is retained for owner Archive/Highlight use; ordinary retention cleanup does not remove approved delivery derivatives unless the asset later becomes `deleted`.
- Explicit Story delete removes managed media and Highlight references.
- Highlights and membership/order remain owner-only server state in S10.

## Migration / schema

Migration `0049_social_stories_s10.sql` introduces the reviewed S10 authority:

- Story audience/archive fields;
- Close Friends;
- replies + idempotency;
- Highlights + Highlight items;
- Story push preference;
- `story_reply` moderation/notification support;
- follow-edge cleanup required by Close Friends.

Do not execute migration `0049` in production without direct authorization.

## Privacy/export boundary

The complete Social owner export includes only bounded owner/requester data:

- own authored Story caption/overlay/audience/lifecycle timestamps;
- owner Close Friends membership timestamps without member identity;
- own reply body/timestamp without target Story/author identity;
- own Highlight title/timestamps;
- own Highlight membership position/add timestamp without internal Story/Highlight IDs;
- own push preference with constant effective delivery false and no provider/token metadata.

Received Social notifications remain excluded. New S10 audit rules must cover every registered candidate table exactly once and dedicated tests lock the S10 exclusions.

## Required merge evidence

Before backend S10 is merge-ready, the final exact head must pass:

1. Backend CI;
2. Backend PostgreSQL CI;
3. Account Deletion Receipt CI.

The permanent PostgreSQL suite must continue to prove migration idempotency, Close Friends visibility/cleanup, owner-only viewers, reply moderation/idempotency/TOCTOU behavior, Archive/Highlight lifecycle, safe-disabled push preference, privacy export, account cascade and sync integrity.

## Coordinated mobile boundary

The mobile S10 package is in mobile PR #643. Its source includes:

- audience selector and Close Friends management;
- cursor-paginated virtualized Close Friends, owner viewers/replies, and Archive surfaces;
- Story reply retry identity;
- strict `story_reply` Notification Center parsing/copy/routing;
- Archive/Highlight create/delete/select and symmetric Story membership Add/Remove;
- provider-unavailable push preference UI without fake delivery.

Runtime rollout order, if later authorized, is backend first and mobile second because the S10 mobile create payload can include a strict audience field that the pre-S10 backend does not accept.

## Remaining authorization gates

After source/CI completion, do not implicitly continue into deployment or richer product work. Still gated:

- backend deployment / production migration execution;
- provider/storage/moderation environment validation;
- real push delivery and native permissions;
- physical-device/native release evidence;
- video Stories, richer composition, DMs/threaded chat, public Highlights, ranking/analytics and advanced media;
- native Steps/health activity;
- deferred Coach product/material expansion.

## Prohibited implicit actions

Do not deploy backend code, execute production migrations, activate providers/export runtime/push delivery, schedule workers, access production data, change credentials/DNS, perform real production object operations, publish OTA/EAS, run native build/install/release actions, or activate production without a direct request.
