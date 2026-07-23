# Strength Strategy Confirmation

Status: Accepted implementation boundary

## Decision

A completed Strength Strategy proposal is never applied to a completed workout session and never mutates workout history. Explicit confirmation creates a new custom workout template through the existing revisioned `SyncService` path.

## Confirmation lifecycle

```text
POST /v1/coach/runs/:runId/confirm
→ authenticate user and device
→ load the persisted completed Strength Strategy run
→ load the immutable `strength-strategy-agent` input snapshot
→ parse the persisted typed proposal
→ rerun deterministic source-set, load, repetition, RPE and volume guardrails
→ derive a stable workout-template UUID from the run ID
→ create a versioned `workouts` sync operation with base revision 0
→ materialize the template and append the sync operation in one transaction
→ mark the coach run applied with template ID, revision, timestamp and confirmation key
→ mobile pulls the authoritative template through ordinary sync
```

## Invariants

- The mobile confirmation request contains only `runId` and an idempotency key.
- Proposed exercises, sets, loads and RPE values are read only from the persisted run.
- Every prescribed set retains its `sourceSetId` and is revalidated against the immutable source context.
- Completed workout sessions are never edited as a confirmation side effect.
- The created template stores the unique exercise list, ordered prescription sets and coach audit metadata.
- The deterministic template ID prevents duplicate templates for the same run.
- Existing confirmation operations are accepted only when entity ID, run ID and prescription payload match.
- Any unexpected existing template, mismatched idempotency operation or guardrail failure returns a typed conflict.
- Model output cannot bypass confirmation or deterministic guardrails.

## Capability rollout

Capability schema version 4 exposes `strength.structuredStrategyConfirmation`. The flag is true only when the structured model provider is configured, because a confirmable proposal cannot be generated otherwise. Older mobile clients remain preview-only.

## Validation

The confirmation boundary is required to pass ESLint, the strict TypeScript build and the complete Vitest suite, including success, deterministic revalidation, idempotent recovery and mismatched-operation conflict cases.

The validation branch contains the exact confirmation implementation head; no runtime behavior is changed solely to trigger CI.
