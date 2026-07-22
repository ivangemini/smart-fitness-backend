# AI Coach Architecture

Status: Accepted foundation

## Decision

The Smart Fitness AI Trainer will use a deterministic-first, multi-stage architecture:

```text
Fastify API
→ Coach Orchestrator
→ Context Builder
→ Deterministic Metrics Workers
→ Specialized LLM Subagents
→ Deterministic Validation / Guardrail Workers
→ Safety & Recovery Review
→ Final Output Engine
→ PostgreSQL / Drizzle
```

A single monolithic LLM prompt is explicitly rejected.

## Goals

- Produce recommendations from authoritative, user-owned product data.
- Keep calculations reproducible and testable.
- Limit each model call to the minimum relevant context.
- Enforce hard safety and product constraints outside the LLM.
- Support retries without duplicate side effects.
- Preserve auditability through versioned structured outputs and validation reports.
- Allow model/provider replacement without changing domain contracts.
- Keep all provider credentials and model calls on the backend.

## Non-goals

The initial AI Coach will not:
- diagnose disease or injury;
- prescribe medication;
- recommend pharmacology, hormone, SARM, or supplement dosing protocols;
- autonomously edit user history;
- silently activate a generated program;
- depend on hidden chain-of-thought storage;
- provide emergency or clinical triage.

## High-level request lifecycle

```text
POST /v1/coach/runs
        │
        ▼
create coach_runs row: queued
        │
        ▼
Coach Orchestrator
        │
        ├── Context Builder
        ├── Data Completeness Worker
        ├── Deterministic Metrics Workers
        ├── Nutrition Agent
        ├── Strength & Volume Agent
        ├── Nutrition Math Validator
        ├── Strength Guardrail Validator
        ├── Safety & Recovery Agent
        ├── Final Guardrail Worker
        └── Output Composer
        │
        ▼
coach_runs: completed | needs_input | rejected | failed
        │
        ▼
GET /v1/coach/runs/:runId
```

The first version should use persisted job state and polling. The mobile request should not remain open for the entire multi-agent run.

## Module boundaries

Recommended backend structure:

```text
src/modules/coach/
├── application/
│   ├── coach-orchestrator.ts
│   ├── create-coach-run.ts
│   └── execute-coach-run.ts
├── context/
│   ├── coach-context-builder.ts
│   ├── coach-context.schemas.ts
│   └── data-completeness.worker.ts
├── agents/
│   ├── nutrition-agent.ts
│   ├── strength-volume-agent.ts
│   ├── safety-recovery-agent.ts
│   ├── structured-model-client.ts
│   └── fixtures/
├── workers/
│   ├── nutrition-metrics.worker.ts
│   ├── nutrition-math.worker.ts
│   ├── strength-metrics.worker.ts
│   ├── strength-guardrail.worker.ts
│   └── final-guardrail.worker.ts
├── contracts/
│   ├── coach-run.schemas.ts
│   ├── nutrition.schemas.ts
│   ├── strength.schemas.ts
│   ├── safety.schemas.ts
│   └── output.schemas.ts
├── policies/
│   ├── nutrition.policy.ts
│   ├── strength.policy.ts
│   └── safety.policy.ts
├── repositories/
│   └── coach-run.repository.ts
├── routes/
│   └── index.ts
└── index.ts
```

This structure is directional rather than mandatory. Existing project conventions should be preserved, but route, orchestration, provider, worker, contract, and persistence responsibilities must remain separated.

## Orchestrator

The Orchestrator is an application service, not an LLM.

Responsibilities:
- load and authorize the run;
- build a minimal context;
- determine which agent stages are eligible;
- call independent stages in parallel where safe;
- pass only validated state between stages;
- enforce bounded retry budgets;
- persist stage transitions;
- stop on hard blocks;
- call the Output Engine only after validation.

The Orchestrator must not:
- contain a large all-purpose prompt;
- calculate nutrition or training metrics itself;
- accept ownership fields from request payloads;
- expose provider responses directly to the client;
- mutate workout or nutrition history as a side effect of generation.

Suggested interface:

```ts
export interface CoachOrchestrator {
  execute(runId: string): Promise<void>;
}
```

## Context Builder

The Context Builder queries PostgreSQL through repositories and Drizzle.

Context must be purpose-specific. Do not load the entire user account into every agent call.

Possible context sections:
- user fitness profile;
- goal and target rate of weight change;
- recent weight trend;
- current nutrition targets;
- aggregated food intake history;
- recent workout sessions and normalized sets;
- exercise metadata;
- training program;
- recovery check-ins;
- declared limitations/injuries;
- available equipment;
- previous active recommendation.

Every context section should carry:
- schema version;
- relevant date range;
- source record identifiers or snapshot hash;
- completeness/quality flags.

Sensitive or irrelevant fields should be omitted before a model call.

## Data completeness

Missing required inputs are not an invitation for the model to guess.

The Data Completeness Worker returns a typed result:

```ts
const dataCompletenessSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('ready'),
  }),
  z.object({
    status: z.literal('needs_input'),
    missingFields: z.array(z.string()),
    messageCode: z.string(),
  }),
]);
```

Examples:
- Nutrition calculations may require age, height, current weight, selected calculation sex, goal, and activity inputs.
- Strength recommendations require normalized sets, canonical exercise IDs, and sufficient recent history.
- Safety review requires explicit limitations/recovery data or must mark those sections unknown.

## Deterministic metrics workers

Metrics are calculated before model interpretation whenever possible.

### Nutrition Metrics Worker

May calculate:
- BMR using an explicitly selected, versioned formula;
- TDEE from a configured activity model;
- recent mean intake;
- weight trend;
- planned energy delta;
- permissible calorie range;
- protein/fat minimum ranges.

It must never invent missing inputs.

### Strength Metrics Worker

May calculate:
- per-set and per-session tonnage;
- volume by exercise and muscle group;
- frequency;
- estimated 1RM using a versioned formula;
- rolling progression trends;
- recent RPE distribution;
- completed versus prescribed work;
- acute-to-recent volume deltas.

All formulas must be pure functions with deterministic tests.

## Specialized subagents

### Nutrition Agent

Input:
- validated profile context;
- deterministic nutrition metrics;
- recent adherence data;
- configured policy ranges.

Output:
- strategy summary;
- calorie target proposal;
- protein/carbohydrate/fat proposal;
- adjustment cadence;
- assumptions and user-facing caveats;
- confidence/data-quality fields.

The agent does not authoritatively calculate macro calories.

### Strength & Volume Agent

Input:
- deterministic strength metrics;
- exercise catalog metadata;
- current program;
- goal;
- equipment;
- declared limitations.

Output:
- proposed sessions/exercises/sets;
- progression strategy;
- target RPE ranges;
- rationale codes;
- substitutions;
- confidence/data-quality fields.

The agent does not decide whether hard volume or injury limits are acceptable.

### Safety & Recovery Agent

This stage reviews already validated Nutrition and Strength proposals together with recovery and limitation context.

Output may classify findings as:
- `hard_block`;
- `needs_input`;
- `modify`;
- `caution`;
- `clear`.

This agent provides semantic review. Final enforcement belongs to deterministic guardrails.

## Structured outputs

Every agent has a dedicated, versioned Zod schema.

Example principles:
- no unbounded arbitrary objects for core output;
- use enums or codes for machine-actionable decisions;
- keep user-facing copy separate from numeric fields;
- include schema version;
- reject unknown or malformed critical fields;
- retain raw provider text only temporarily for debugging, not as the product contract.

Suggested generic result:

```ts
export type AgentResult<T> = {
  schemaVersion: string;
  output: T;
  provider: string;
  model: string;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
};
```

## Provider abstraction

Use a backend-only abstraction:

```ts
export interface StructuredModelClient {
  generateStructured<T>(request: {
    agent: string;
    schemaVersion: string;
    promptVersion: string;
    input: unknown;
    schema: z.ZodType<T>;
  }): Promise<AgentResult<T>>;
}
```

Provider implementations own:
- SDK-specific request formatting;
- model identifiers;
- provider structured-output settings;
- timeout/cancellation mapping;
- provider error normalization;
- token usage extraction.

The Orchestrator depends on `StructuredModelClient`, not on a vendor SDK.

## Nutrition Math Worker

The worker recalculates energy represented by proposed macros:

```text
macroCalories = 4 × proteinGrams + 4 × carbohydrateGrams + 9 × fatGrams
```

Validation should use a versioned tolerance policy because integer grams create rounding differences.

Example result:

```ts
const nutritionMathResultSchema = z.object({
  status: z.enum(['valid', 'normalized', 'invalid']),
  targetCalories: z.number(),
  calculatedCalories: z.number(),
  absoluteDifference: z.number(),
  relativeDifference: z.number(),
  normalizedMacros: z
    .object({
      proteinGrams: z.number(),
      carbohydrateGrams: z.number(),
      fatGrams: z.number(),
    })
    .optional(),
  issues: z.array(z.string()),
});
```

Policy:
- trivial rounding difference: normalize deterministically;
- material mismatch: reject the proposal and retry Nutrition Agent with typed issues;
- final invalid attempt: mark the stage rejected.

## Strength Guardrail Worker

The guardrail evaluates a proposed plan against a versioned policy configuration.

Possible rules:
- maximum week-over-week volume increase;
- maximum hard sets by muscle group;
- maximum frequency changes;
- RPE constraints;
- minimum recovery spacing;
- prohibited or substituted movements for declared limitations;
- unsupported equipment;
- invalid progression increments;
- duplicate or contradictory prescriptions.

Rules should produce stable codes:

```ts
export type GuardrailIssue = {
  code: string;
  severity: 'hard_block' | 'modify' | 'warning';
  path: string;
  message: string;
  suggestedCorrection?: unknown;
};
```

The LLM cannot waive a `hard_block`.

## Retry loop

Retries are bounded per stage.

Recommended maximum:
- three attempts total for structured-output or deterministic validation failure.

Flow:
1. run agent;
2. parse with Zod;
3. run deterministic validator;
4. if valid, continue;
5. if invalid and retryable, send only typed validation issues and relevant prior proposal fields to the same agent;
6. stop after the configured maximum;
7. persist `rejected` or `failed` with a stable reason code.

Do not retry:
- ownership failures;
- missing required user data;
- hard policy blocks that cannot be corrected;
- invalid request scope;
- cancelled runs;
- non-transient provider authentication/configuration failures.

## Output Engine

The Output Engine accepts only validated stage outputs.

Responsibilities:
- compose a stable client DTO;
- separate recommendations from explanatory text;
- include data-quality and limitation flags;
- persist the final recommendation;
- link the recommendation to the originating run;
- mark whether explicit user acceptance is required;
- avoid automatically overwriting active targets/programs.

Example top-level states:
- `completed`;
- `needs_input`;
- `rejected`;
- `failed`.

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

- add this ADR and backend agent instructions;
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

## Consequences

Positive:
- calculations remain reproducible;
- provider/model changes are isolated;
- hard limits cannot be bypassed by prompt behavior;
- outputs are auditable and versionable;
- failures are typed rather than silently accepted.

Costs:
- more contracts and persistence than a single prompt;
- additional latency from multiple stages;
- more test fixtures and policy versioning;
- job lifecycle and retry management are required.

These costs are accepted because the product operates on user fitness, nutrition, and recovery data where correctness and predictable failure behavior matter more than prompt simplicity.
