# Smart Fitness Backend Current Status

Updated: 2026-08-08

## Verified repository baseline

Before the complete Social projection implementation slice:

- backend `main`: `787965c0616d7cb3e5a7298d522f7aa81309b0c1`;
- mobile `main`: `0d0901acd76e1435088c9b88bb28bb86a769e8f0`;
- backend PR #187 resolved the remaining follow-request-history policy test alignment;
- backend PR #188 merged the bounded outgoing relationship source plan;
- backend PR #189 merged the bounded owner-authored activity source plan and cleared the executable Social policy/source-plan blocker list;
- backend PR #190 is the complete Social source/projection implementation and PostgreSQL-evidence slice.

Always re-check both repositories and open pull requests before work. This file records a checkpoint, not a live Git query.

## Source state

Backend source contains:

- ownership-safe revisioned synchronization for the full current mobile entity set;
- deterministic and structured Nutrition, Strength, Safety & Recovery, and Combined Coach flows;
- provider-neutral capability gates and safe disabled defaults;
- account deletion and durable deletion-receipt recovery;
- executable technical, retention, and privacy inventories;
- fail-closed analytics and consent prerequisites;
- disabled-by-default data-access export preparation and optional route composition;
- durable PostgreSQL export-attempt limiting;
- seven complete ownership-safe export projections:
  - `profile_and_account_metadata`;
  - `progress_measurements_and_weight`;
  - `limitations_recovery_and_safety_context`;
  - `nutrition_and_meal_data`;
  - `workouts_programs_and_exercises`;
  - `coach_reviews_proposals_and_run_history`;
  - `social_relationships_and_account_activity`;
- the earlier bounded non-surface Social source, `social_profile_and_authored_posts`, retained as focused evidence and compatibility context.

No projection is assembled into a downloadable export by default.

## Complete Social projection

Decision `complete_social_projection_implemented_with_postgresql_evidence` allows the reviewed `social_relationships_and_account_activity` source/projection implementation after all Social audit policy/source-plan blockers were resolved.

The complete source:

- verifies an active authenticated owner;
- uses one read-only PostgreSQL `REPEATABLE READ` transaction;
- exports only the owner's Social profile and active authored workout posts;
- exports outgoing follows, current pending outgoing follow requests, and outgoing blocks without counterpart identity;
- exports owner-authored reactions and comments only when the target is currently readable;
- omits incoming follows/requests, incoming blocks, target/counterpart identity, other-user comments, resolved request history, deleted post history, managed-media values, notification rows, internal IDs, revisions, idempotency keys, raw JSON, moderation internals, and provider/operational metadata;
- deterministically orders rows with internal IDs used only as non-exported tie-breakers;
- fails closed above 1,000 authored posts and above 5,000 rows for each reviewed relationship/activity table.

Readable activity targets require an active, moderation-visible post and target profile, no block in either direction, and a current follow for private non-self target authors.

PostgreSQL evidence covers ownership isolation, incoming-edge exclusion, target visibility/block/moderation/deletion behavior, secret/internal-field exclusion, and fail-closed relationship/comment/reaction overflow. The PostgreSQL workflow explicitly executes this evidence.

## Social exclusions that remain unchanged

Complete Social projection implementation does not broaden previously conservative policy decisions:

- received `social_notifications` remain permanently excluded;
- notification actor/target-free source planning remains a retained non-implementable specification;
- managed media remains on the separate `managed_media_metadata` notice-only / mixed-policy-review surface;
- managed-media notice projection and binary export remain unimplemented;
- incoming blocks remain permanently excluded;
- incoming follows and follow requests remain permanently excluded;
- counterpart and target representation remain omitted.

The earlier `sourceImplementationAllowed: false` values inside individual policy/source-plan decision records remain historical non-authorization boundaries for those isolated decisions. Final implementation approval is represented separately by `SOCIAL_EXPORT_PROJECTION_IMPLEMENTATION_ALLOWED` and the complete-projection implementation decision.

## Data-access route and delivery state

The complete Social projection is source-complete but not product-available.

Unchanged boundaries:

- default `createApp()` does not compose the optional data-access export route;
- optional `POST /v1/privacy/data-access/export/prepare` remains fail closed and returns `DATA_EXPORT_NOT_AVAILABLE` after authentication, structural validation, attempt limiting, and same-invocation password re-verification;
- export preparation does not invoke complete projections;
- multi-surface assembly is not implemented;
- export audit persistence is not implemented;
- archive generation is not implemented;
- secure delivery is not implemented;
- mobile export UI is not implemented;
- no deployment or production activation is implied by source completion.

## P9-B3 retention evidence

Provider/environment retention evidence remains externally blocked until exact selected environments can prove maximum lifetime, access, expiry/deletion behavior, failure monitoring, account-deletion handling, and bounded exceptional-retention behavior.

Do not replace evidence blockers with generic provider documentation or assumptions.

## P9-C analytics and consent

Analytics, crash collection, performance telemetry, attribution, advertising tracking, and generic measurement remain disabled.

The existing fail-closed activation, event/property, and consent-state contracts remain source controls only. Activation still requires purpose/region policy decisions, exact provider evidence, persistence/ownership semantics, reviewed disclosures, product behavior, localization/accessibility, and separate implementation approval.

## Next safe P9-D boundary

With seven complete candidate projections now implemented, the next safe source-only work is **not** to activate the route automatically.

The next reviewed package should address one of:

1. complete multi-surface assembly behind the existing fail-closed preparation boundary;
2. export audit-record persistence and lifecycle semantics;
3. secure archive/delivery design without production activation;
4. mobile companion export requirements and UX contracts;
5. managed-media notice wording/projection after its mixed-policy review.

Route composition, archive delivery, deployment, production migration execution, provider activation, and production data access remain separate authorization-gated actions.

## Operational and physical evidence

Still authorization-gated:

- provider/staging execution;
- backend deployment;
- production migration execution;
- worker scheduling;
- provider lifecycle/deletion proof;
- standalone-runtime and physical-device release validation;
- native build, OTA/EAS publication, rollback execution, and store submission.

## Validation boundary

For the complete Social implementation slice, the exact implementation/evidence head must pass:

```bash
npm run lint
npm run format:check
npm run build
npm test
```

and the authoritative PostgreSQL workflow must pass migration application/idempotency, migrated schema, Social API plus complete Social export evidence, and Sync PostgreSQL correctness.

Source-level green evidence does not constitute deployment or production verification.
