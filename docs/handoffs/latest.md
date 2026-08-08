# Latest Handoff

Updated: 2026-08-08

## Checkpoint

Complete Social data-access projection implementation/evidence continuation baseline:

- backend `main` before this slice: `787965c0616d7cb3e5a7298d522f7aa81309b0c1`;
- mobile `main`: `0d0901acd76e1435088c9b88bb28bb86a769e8f0`;
- backend PR #187 resolved follow-request-history contract/test alignment;
- backend PR #188 merged the bounded relationship source plan;
- backend PR #189 merged the bounded activity source plan and cleared Social policy/source-plan blockers;
- backend PR #190 implements the complete `social_relationships_and_account_activity` source/projection and PostgreSQL evidence without route activation.

This file must be refreshed after merge or whenever active blockers, implemented projection count, repository baseline, or next safe action materially changes.

## Complete Social source boundary

The new complete Social source:

- verifies an active authenticated owner;
- uses one read-only `REPEATABLE READ` PostgreSQL transaction across profile, authored posts, outgoing graph rows, and activity eligibility;
- preserves strict version-1 workout snapshot parsing;
- includes outgoing follows, current pending outgoing follow requests, and outgoing blocks without counterpart identity;
- includes owner-authored reactions/comments only when the target is currently readable;
- omits incoming relationship/request/block edges, received notifications, counterpart/target identity, other-user comments, deleted request/post history, managed-media values, internal IDs, ownership IDs, revisions, idempotency keys, and raw JSON;
- fails closed above the reviewed bounds rather than truncating.

Readable activity requires an active and moderation-visible post/profile, no block in either direction, and a current follow for private non-self target authors.

The version-1 projection is `social_relationships_and_account_activity`. It is the seventh complete ownership-safe candidate projection.

## Evidence

The implementation/evidence head has dedicated coverage for:

- projection serialization and absence of target/counterpart/internal identifiers;
- owner and cross-user isolation;
- incoming-edge exclusion;
- public targets;
- followed private targets;
- private unfollowed targets;
- blocked targets;
- moderation-restricted targets;
- deleted targets;
- missing and deleted owners;
- fail-closed outgoing-follow overflow;
- fail-closed eligible comment overflow;
- fail-closed eligible reaction overflow.

`Backend PostgreSQL CI` explicitly executes `tests/data-access-export-social-complete-postgres.test.ts` in addition to migration, Social API, and Sync PostgreSQL validation.

Existing owned-content evidence continues to cover strict malformed-snapshot rejection, authored-post overflow, and repeatable-read consistency for the profile/post subset.

## Implementation approval boundary

Final Social implementation approval is represented by:

- decision `complete_social_projection_implemented_with_postgresql_evidence`;
- `SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_ALLOWED = true`;
- the seven-surface implementation-registry alignment test.

Earlier per-decision `sourceImplementationAllowed: false` fields remain historical safeguards showing that an isolated policy or source-plan decision did not independently authorize implementation. They do not activate notifications or managed media.

Received notifications remain permanently excluded and their retained source plan remains non-implementable. Managed media remains notice-only / mixed-policy-review and unimplemented as a notice or binary projection.

## Route and product state

Do not confuse source implementation with public export availability.

Still unchanged and fail closed:

- default `createApp()` does not compose the optional data-access route;
- `/v1/privacy/data-access/export/prepare`, when explicitly composed, still returns `DATA_EXPORT_NOT_AVAILABLE` after its existing authentication, request, attempt-limit, and password checks;
- preparation does not invoke the complete projection;
- there is no multi-surface assembler;
- there is no export audit-record persistence;
- there is no archive generator;
- there is no secure delivery path;
- there is no mobile export UI;
- no deployment or production migration has been performed by this slice.

## Current continuation boundary

After PR #190 is exact-head green and merged:

1. Re-check backend/mobile `main` and open pull requests.
2. Synchronize the canonical mobile implementation plan to the seven-projection backend state.
3. Keep P9-B3 exact provider/environment retention evidence blocked until real evidence is available.
4. Keep P9-C collection paths disabled.
5. For P9-D, choose one bounded next package rather than activating everything at once.

Recommended next P9-D package: define **complete multi-surface assembly** behind the existing fail-closed preparation boundary, with strict selected-surface dispatch, all-or-nothing failure semantics, deterministic schema/version metadata, no archive/delivery side effects, and tests proving that unavailable or notice-only surfaces fail closed.

Do not combine assembly with route activation, archive generation, secure delivery, mobile UI, deployment, provider activation, or production execution.

## Validation required on final head

- `npm run lint`;
- `npm run format:check`;
- `npm run build`;
- full `npm test`;
- PostgreSQL migration application and idempotency;
- migrated-schema validation;
- Social API plus complete Social export PostgreSQL evidence;
- Sync PostgreSQL correctness.

Do not carry forward a green run from a pre-gate or pre-documentation head.

## Prohibited implicit actions

Do not perform or claim backend deployment, production migration execution, route activation, archive generation, secure delivery, managed-media notice/binary implementation, provider activation, worker scheduling, destructive cleanup, credential/DNS changes, OTA/EAS publication, native release actions, or production activation without direct authorization.
