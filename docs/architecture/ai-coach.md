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

Detailed specifications:
- [Pipeline, agents, workers, validation, and output](./ai-coach-pipeline.md)
- [Persistence, API, testing, and rollout](./ai-coach-delivery.md)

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

## Architectural invariants

The linked specifications are subordinate to these invariants:

1. User ownership is derived from authenticated server context, never from model or request payload fields.
2. Authoritative calculations and hard limits remain deterministic TypeScript workers.
3. Every model output is strictly parsed through a versioned contract before use.
4. Retry budgets are bounded and typed failures are persisted.
5. Provider identifiers, prompts, SDK payloads, and secrets remain behind `StructuredModelClient`.
6. Safety hard blocks cannot be waived by a model response.
7. Generated recommendations require explicit confirmation before changing active targets or programs.
8. The system stores structured results and concise audit metadata, not hidden chain-of-thought.
9. Mobile clients consume stable backend DTOs and never call model providers directly.
10. Context is purpose-specific and excludes irrelevant or sensitive fields before model execution.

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
