# Social relationship counterpart export disposition

Updated: 2026-08-08

## Decisions

Outgoing follow counterpart decision ID: `outgoing_follow_counterpart_identity_omitted`.

Outgoing follow-request counterpart decision ID: `outgoing_follow_request_counterpart_identity_omitted`.

For account data-access export, current outgoing `social_follows` and current pending outgoing `social_follow_requests` may describe the authenticated owner's relationship activity without identifying the counterpart account.

Counterpart identity is always omitted.

## Representation boundary

For outgoing follows, the maximum candidate representation remains:

- relationship direction;
- creation timestamp.

For current pending outgoing follow requests, the maximum candidate representation remains:

- relationship direction;
- creation timestamp;
- update timestamp.

The export must not include or derive:

- counterpart internal account or profile IDs;
- username;
- display name;
- bio;
- profile visibility;
- avatar or managed-media references;
- any profile snapshot;
- historical username or other identity reconstruction.

Incoming follows and incoming follow requests remain permanently excluded under their existing decisions.

## Lifecycle rationale

Both relationship tables reference users with `ON DELETE CASCADE`, so account deletion removes the relationship row rather than leaving an orphaned counterpart identifier.

The normal Social graph service also clears follows and follow requests when a block is created. Runtime list endpoints may join full current Social profiles for UI display, but that UI representation is not the data-access export contract.

Because counterpart identity is absent from export, later username changes, profile edits, visibility changes, moderation state, or profile availability have no export-representation effect. The export does not reconstruct historical identity.

## Resulting audit state

The `counterpart_identity_representation` policy blocker is resolved for both relationship tables.

Both `social_follows` and `social_follow_requests` move from `blocked_policy_decision` to `blocked_source_plan`. Their remaining blocker is only:

- `deterministic_bounds_and_snapshot_semantics`.

The global Social blocker list likewise narrows to deterministic source-plan semantics only.

This is contract readiness only. Source implementation remains disabled.

## Explicit non-scope

This decision adds no relationship query, repository method, DTO, route, migration, complete Social projection, archive, delivery path, mobile UI, deployment, provider activation, or production action.
