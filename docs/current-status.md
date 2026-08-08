# Smart Fitness Backend Current Status

Updated: 2026-08-08

## Verified repository baseline

Before the multi-surface assembly slice:

- backend `main`: `8f9ef546ec343a45007205077268cd5447ec6cc5`;
- mobile `main`: `0d0901acd76e1435088c9b88bb28bb86a769e8f0`;
- backend PR #190 merged the complete ownership-safe `social_relationships_and_account_activity` source/projection and PostgreSQL evidence;
- no open pull requests remained immediately after PR #190;
- backend PR #191 is the bounded source-only deterministic multi-surface assembly slice.

Always re-check both repositories and open pull requests before work. This file is a checkpoint, not a live Git query.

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
- seven complete ownership-safe candidate export projections:
  - `profile_and_account_metadata`;
  - `workouts_programs_and_exercises`;
  - `nutrition_and_meal_data`;
  - `progress_measurements_and_weight`;
  - `limitations_recovery_and_safety_context`;
  - `coach_reviews_proposals_and_run_history`;
  - `social_relationships_and_account_activity`;
- a source-only deterministic assembler for those seven candidate projections;
- the earlier bounded non-surface Social source, `social_profile_and_authored_posts`, retained as focused evidence and compatibility context.

No export is product-available by default.

## Complete Social projection

PR #190 completed the reviewed Social source/projection after the executable Social policy/source-plan blockers were resolved.

The complete source:

- verifies an active authenticated owner;
- uses one read-only PostgreSQL `REPEATABLE READ` transaction;
- exports only the owner's Social profile and active authored workout posts;
- exports outgoing follows, current pending outgoing follow requests, and outgoing blocks without counterpart identity;
- exports owner-authored reactions and comments only when the target is currently readable;
- omits incoming follows/requests/blocks, target/counterpart identity, other-user comments, resolved request history, deleted post history, managed-media values, notification rows, internal IDs, revisions, idempotency keys, raw JSON, moderation internals, and provider/operational metadata;
- fails closed above the reviewed source bounds.

Received `social_notifications` remain permanently excluded. Managed media remains a separate notice-only / mixed-policy-review surface with no notice or binary projection.

## Multi-surface assembly boundary

PR #191 adds schema version 1 of the internal `json_v1` assembler for the seven complete candidate projections.

The assembler:

- accepts only the seven complete `candidate_export` surface IDs;
- rejects notice-only surfaces before any loader runs;
- preflights every selected loader before execution;
- normalizes selected surfaces into one canonical deterministic order;
- invokes only selected loaders;
- verifies each returned projection surface ID and schema version;
- returns no partial projection payload if any selected loader is unavailable, throws, or returns a mismatched contract;
- emits no authenticated owner identifier or repository error text in its result.

The assembler is intentionally not connected to `prepareDataAccessExport` or to the optional route. The standing preparation blocker is `assembly_not_integrated`.

Focused evidence: `docs/privacy/data-access-export-assembly.md`.

## Data-access route and delivery state

The seven projections and their assembler are source-complete but not product-available.

Unchanged boundaries:

- default `createApp()` does not compose the optional data-access export route;
- optional `POST /v1/privacy/data-access/export/prepare`, when explicitly composed, still fails closed after authentication, structural validation, attempt limiting, and same-invocation password re-verification;
- preparation does not invoke the assembler;
- export audit persistence is not implemented;
- export idempotency and committed-response-loss recovery are not implemented;
- no cross-surface PostgreSQL snapshot contract is claimed;
- archive generation is not implemented;
- secure expiring/revocable delivery is not implemented;
- mobile export UI is not implemented;
- no deployment or production migration is implied by source completion.

## P9-B3 retention evidence

Provider/environment retention evidence remains externally blocked until exact selected environments can prove maximum lifetime, access, expiry/deletion behavior, failure monitoring, account-deletion handling, and bounded exceptional-retention behavior.

Do not replace evidence blockers with generic provider documentation or assumptions.

## P9-C analytics and consent

Analytics, crash collection, performance telemetry, attribution, advertising tracking, and generic measurement remain disabled.

Existing fail-closed activation, event/property, and consent-state contracts remain source controls only. Activation still requires purpose/region policy decisions, exact provider evidence, persistence/ownership semantics, reviewed disclosures, product behavior, localization/accessibility, and separate implementation approval.

## Next safe P9-D boundary

After PR #191 is exact-head green and merged, do not activate the route automatically.

The recommended next bounded package is **export auditability and idempotency semantics**:

- define one ownership-safe export attempt/audit record contract;
- define request identity and retry semantics without persisting passwords, selected payloads, full secrets, or reusable authorization proofs;
- define committed-response-loss behavior and deterministic replay expectations;
- define bounded retention and deletion interaction for audit metadata;
- keep archive generation, secure delivery, route activation, mobile UI, deployment, provider configuration, and production execution out of that slice.

Cross-surface snapshot/pagination semantics and maximum assembled-size limits also remain separate reviewed concerns before delivery can be enabled.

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

For PR #191, the exact final head must pass authoritative Backend CI including:

```bash
npm run lint
npm run format:check
npm run build
npm test
```

No database schema or migration is changed by this slice. Source-level green evidence does not constitute deployment or production verification.
