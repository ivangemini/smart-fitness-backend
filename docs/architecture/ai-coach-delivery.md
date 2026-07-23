# AI Coach Delivery and Verification

Status: Accepted foundation

This document contains the persistence, API, testing, and rollout specification for the [AI Coach architecture decision](./ai-coach.md).

## Persistence model

### coach_runs

Suggested fields:
- `id`;
- `userId`;
- `status`;
- `requestType`;
- `contextSchemaVersion`;
- `outputSchemaVersion`;
- `promptVersion`;
- `policyVersion`;
- `inputSnapshotHash`;
- `finalOutput` JSONB;
- `failureCode`;
- `startedAt`;
- `completedAt`;
- sync/audit columns.

### coach_agent_runs

Suggested fields:
- `id`;
- `coachRunId`;
- `agentType`;
- `attempt`;
- `provider`;
- `model`;
- `schemaVersion`;
- `promptVersion`;
- `status`;
- `latencyMs`;
- `inputTokenCount`;
- `outputTokenCount`;
- `structuredOutput` JSONB;
- `validationErrors` JSONB;
- `createdAt`.

### coach_recommendations

Suggested fields:
- `id`;
- `userId`;
- `coachRunId`;
- `recommendationType`;
- `status`;
- `validFrom`;
- `validTo`;
- `payload` JSONB;
- `supersedesId`;
- sync/audit columns.

Do not store chain-of-thought. Store structured results and concise validation/audit metadata only.

## API contract

Initial routes:

```text
POST /v1/coach/runs
GET  /v1/coach/runs/:runId
GET  /v1/coach/recommendations
GET  /v1/coach/recommendations/:recommendationId
POST /v1/coach/recommendations/:recommendationId/accept
POST /v1/coach/recommendations/:recommendationId/dismiss
```

The create endpoint should accept an idempotency key and return `202 Accepted`.

Acceptance should be a separate explicit command. Generation must not silently update the active training program or nutrition target.

## Testing strategy

### Pure worker tests

Cover:
- macro reconciliation;
- BMR/TDEE formulas and missing inputs;
- tonnage and estimated 1RM;
- volume changes;
- guardrail boundaries;
- injury movement restrictions;
- rounding and unit normalization.

### Agent contract tests

Use fixture model clients to test:
- valid structured output;
- malformed output;
- schema-version mismatch;
- retry success;
- retry exhaustion;
- timeout/provider failure;
- cancellation.

### Orchestrator tests

Cover:
- data completeness stop;
- independent agent parallelism;
- validation ordering;
- hard-block stop;
- persistence after every stage;
- duplicate job execution;
- idempotent run creation;
- final DTO composition.

### Integration tests

Use a test database for:
- ownership isolation;
- context queries;
- run state transitions;
- recommendation acceptance;
- migration compatibility.

## Rollout plan

### Phase 0 — architecture foundation

- add the ADR and backend agent instructions;
- unify mobile API host configuration;
- document shared DTO and sync conventions.

### Phase 1 — data and sync readiness

- complete revision persistence;
- expand synchronization beyond weight history;
- normalize workout sets and RPE;
- add typed fitness profile, limitations, and recovery check-ins.

### Phase 2 — deterministic coach foundation

- add pure metrics/validation workers;
- add `coach_runs` schema;
- add mocked subagents;
- implement job state and bounded retries.

### Phase 3 — Nutrition vertical slice

- connect one structured-output model provider;
- enable Nutrition Agent only;
- require Math Worker validation;
- return recommendations without automatic activation.

### Phase 4 — Strength & Volume

- require sufficient normalized workout history;
- add strength metrics and hard guardrails;
- enable plan proposal and explicit acceptance.

### Phase 5 — combined review

- add Safety & Recovery Agent;
- combine validated nutrition and strength proposals;
- add final guardrail approval and user-facing output.
