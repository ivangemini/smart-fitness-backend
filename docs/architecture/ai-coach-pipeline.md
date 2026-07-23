# AI Coach Pipeline Specification

Status: Accepted foundation

This document contains the detailed execution-pipeline specification for the [AI Coach architecture decision](./ai-coach.md).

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
