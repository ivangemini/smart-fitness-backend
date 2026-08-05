# Social managed-media data-access disposition

Status: P9-D executable privacy decision; notice implementation remains blocked.

Decision ID: `managed_media_notice_only`.

## Decision

Social avatar and workout-post media are not part of the bounded `social_profile_and_authored_posts` source and are not embedded into the registered `social_relationships_and_account_activity` surface.

Both bindings use the separate registered surface `managed_media_metadata` with disposition `notice_only` and row scope `mixed_policy_review`.

This resolves only the previously open managed-media disposition question. It does not implement a managed-media projection, human-readable notice, binary export, archive, delivery path, route, or mobile control.

## Covered bindings

The decision applies to:

- `social_profiles.avatar_url`;
- `social_profiles.avatar_media_asset_id`;
- `social_workout_posts.media_asset_id`.

For both profile avatars and workout-post media, the owned-content source action is `exclude`.

If a reference is missing, deleted, rejected, failed, unavailable, or otherwise not usable, the owner's non-media profile/post content remains independently exportable. The source must not substitute an internal asset ID, raw URL, object key, descriptor, hash, moderation result, or provider field.

## Excluded data classes

The owned-content source and any future raw Social relationship/activity projection exclude:

- raw media URLs;
- managed-media asset IDs;
- public media descriptors;
- quarantine, normalized-master, delivery, or other private object keys;
- source and normalized hashes;
- provider or model identifiers;
- classifier, OCR, moderation, and fitness/risk signals;
- manual-review metadata;
- appeal and legal-hold metadata;
- cleanup, delivery, processing-lease, and retention internals.

These exclusions apply even when an asset is approved and publicly displayable in the product.

## Notice-only surface

The existing preparation registry assigns the following governance tables to `managed_media_metadata` as `notice_only` and `mixed_policy_review`:

- `social_media_appeals`;
- `social_media_assets`;
- `social_media_cleanup_events`;
- `social_media_cleanup_operations`;
- `social_media_legal_holds`;
- `social_media_review_actions`;
- `social_media_review_evidence_exports`.

Those rows contain mixed user, safety, reviewer, legal-hold, provider, storage, and operational lifecycle data. They must not be serialized as raw records.

A future reviewed notice may explain that managed media is processed and governed separately. Exact user-facing wording, selected metadata, provider/environment evidence, retention statements, binary delivery, and exceptional legal/safety handling remain unresolved.

## Executable contract

The source contract is:

- `src/privacy/data-access-export-social-media-disposition.ts`;
- `src/privacy/data-access-export-social-audit.ts`;
- `tests/data-access-export-social-audit.test.ts`.

The guard requires:

- exactly two Social media bindings;
- `exclude` behavior in owned-content sources;
- `managed_media_metadata` as the separate notice surface;
- `notice_only` disposition and `mixed_policy_review` row scope;
- exact agreement with every managed-media governance table in the preparation registry;
- continued exclusion of raw avatar/media references from the Social audit;
- `SOCIAL_MANAGED_MEDIA_NOTICE_PROJECTION_IMPLEMENTATION_ALLOWED = false`;
- `SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_ALLOWED = false`.

## Remaining Social blockers

The full Social projection remains blocked on:

- counterpart identity representation;
- incoming third-party relationship and activity disclosure;
- outgoing-block counterpart representation while permanently excluding incoming blocks;
- target representation for owner-authored comments and reactions;
- notification actor and target representation;
- deleted, blocked, private, and inaccessible target semantics;
- deterministic bounds, ordering, and snapshot semantics for every remaining table.

## Authorization boundary

This decision does not authorize querying managed-media governance rows, returning public descriptors or binaries, generating archives, enabling the optional export route, selecting a storage or delivery provider, publishing privacy wording, deploying backend changes, running production migrations, or activating production behavior.
