# Coach Proposal Confirmation

Status: Accepted

## Decision

Coach proposal generation and proposal application are separate operations.

A completed proposal is immutable evidence of what was evaluated. It is not permission to mutate user state automatically.

Nutrition target proposals use this lifecycle:

```text
POST /v1/coach/nutrition/runs
→ deterministic context snapshot
→ deterministic proposal
→ deterministic guardrail
→ persisted coach run with applied=false

POST /v1/coach/runs/:runId/confirm
→ authorize run ownership
→ parse persisted proposal
→ verify target ID and target revision
→ compare current target values with proposal snapshot
→ re-run deterministic guardrail
→ create ordinary revisioned sync operation
→ mark run applied=true
```

## Invariants

- Mobile never sends proposed calories or macros to the confirmation endpoint.
- Confirmation reads proposed values only from the persisted coach run result.
- Only a completed `nutrition_target_proposal` with a `valid` deterministic guardrail can be confirmed.
- The proposal stores the target ID and target revision used during generation.
- Confirmation fails with a typed conflict when the target revision or values changed.
- Guardrails run again immediately before the write.
- A valid proposal is never approved for automatic application.
- The write must pass through `SyncService`; direct writes to `nutrition_targets` are prohibited.
- The resulting sync operation is visible to normal mobile pull synchronization.
- Confirmation is idempotent.
- Recovery from a partially completed confirmation accepts an existing sync operation only when its entity, base revision, and proposed macro payload exactly match the persisted proposal.
- A no-op reconciliation may be marked confirmed without creating a new target revision.

## Endpoint contract

```http
POST /v1/coach/runs/:runId/confirm
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "idempotencyKey": "client-generated-key"
}
```

The request does not contain target values.

## Conflict codes

- `COACH_PROPOSAL_NOT_CONFIRMABLE`
- `COACH_TARGET_UNAVAILABLE`
- `COACH_TARGET_STALE`
- `COACH_PROPOSAL_REVALIDATION_FAILED`
- `COACH_CONFIRMATION_IDEMPOTENCY_CONFLICT`
- `COACH_CONFIRMATION_SYNC_CONFLICT`

## Transaction and recovery model

The current sync service owns revision allocation and entity materialization. Confirmation therefore uses an idempotent two-step recovery model:

1. create or recover the matching sync operation;
2. mark the coach run result as applied.

If step 1 succeeds and step 2 fails, retrying the same confirmation key recovers the exact matching applied sync operation and completes step 2. An operation with the same key but different payload is treated as a conflict.

## Mobile behavior

The app may show an explicit Apply action only for a valid, unapplied proposal. Before applying, it must explain that:

- values will change;
- the proposal may be stale;
- the backend will revalidate it;
- a conflict requires generating a new proposal.

After successful confirmation, normal sync pull updates local nutrition targets. The UI must not mutate the local target optimistically from the proposal payload.
