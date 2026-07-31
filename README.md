# smart-fitness-backend

Production backend foundation for `smart-fitness-app`.

## Stack

- Node.js 22 LTS
- TypeScript
- Fastify
- Drizzle ORM
- PostgreSQL
- Zod
- Pino
- Docker Compose
- Caddy
- Vitest
- ESLint

## Scripts

- `npm run build`
- `npm test`
- `npm run dev`
- `npm run lint`
- `npm run format`
- `npm run db:migrate`
- `npm run start:production`

Run `npm run db:migrate` before starting a deployment that includes new schema migrations.

## Architecture

- Agent/development instructions: [AGENTS.md](AGENTS.md)
- AI Coach architecture: [docs/architecture/ai-coach.md](docs/architecture/ai-coach.md)
- Coach proposal confirmation: [docs/architecture/coach-proposal-confirmation.md](docs/architecture/coach-proposal-confirmation.md)
- Safety and Recovery boundary: [docs/architecture/safety-recovery.md](docs/architecture/safety-recovery.md)
- Social content moderation: [docs/architecture/social-content-moderation.md](docs/architecture/social-content-moderation.md)
- Production deployment: [docs/deployment.md](docs/deployment.md)

The AI Coach must use the deterministic-first pipeline documented above:

```text
Fastify endpoint
→ Orchestrator
→ typed specialized Subagents
→ deterministic TypeScript Workers / Validation
→ Output Engine
→ PostgreSQL / Drizzle
```

A monolithic LLM prompt is not an accepted implementation.

## Health

- `GET /health`

## Authentication and profile

- `POST /v1/auth/register`
- `POST /v1/auth/login`
- `POST /v1/auth/refresh`
- `POST /v1/auth/logout`
- `DELETE /v1/auth/account`
- `GET /v1/auth/me`
- `GET /v1/user`
- `PATCH /v1/user`

Account deletion requires a valid access token and the current password. Ownership is derived only from the authenticated session. A successful deletion permanently removes the user row; PostgreSQL cascades remove owned sessions, devices, synchronization records, Coach runs, workouts, nutrition records, measurements, templates, custom entities, and Social moderation audit rows. Existing tokens become invalid, and the deleted email can be registered again.

## Synchronization

- `POST /v1/sync/push`
- `POST /v1/sync/pull`
- `GET /v1/sync/status`

Normalized sync materializes weight history, workout sessions, workout templates, food entries, nutrition targets, fitness profiles, user limitations, and recovery check-ins. Each operation carries an entity revision and an idempotency key. The server must not accept ownership fields from the client payload.

Apply migration `0006_fitness_profiles` before enabling fitness-profile synchronization. The table stores one revisioned profile per user. Date of birth is authoritative; a mutable numeric age is intentionally not stored. `calculationSex` is a formula input rather than an identity field.

Apply migration `0007_safety_recovery` before enabling limitation or recovery synchronization and the Safety Recovery Coach route. Limitations and recovery check-ins are separate normalized records rather than mutable profile fields.

## Strength Coach

- `POST /v1/coach/strength/runs`
- `POST /v1/coach/runs/:runId/confirm`
- `GET /v1/coach/runs/:runId`

Supported request types:

- `session_review`
- `next_workout_proposal`
- `strength_strategy_proposal`

Strength context is built from completed normalized workout sessions and sets. The deterministic mock proposal remains available without a model provider. The structured Strength Strategy path uses a strict source-set contract, bounded repair attempts and deterministic load, repetition, RPE and volume guardrails. Confirmation creates a new prescribed workout template through `SyncService`; completed workout history is never changed.

## Nutrition Coach

- `POST /v1/coach/nutrition/runs`
- `POST /v1/coach/runs/:runId/confirm`
- `GET /v1/coach/runs/:runId`

Supported request types:

- `nutrition_review`
- `nutrition_target_proposal`
- `nutrition_strategy_proposal`

`nutrition_review` calculates deterministic intake, completeness, target-comparison and protein-per-kilogram metrics from synchronized records.

When the synchronized fitness profile passes the readiness gate, the Nutrition Orchestrator runs a versioned energy worker before any model stage. It calculates age, converts body weight to kilograms, applies Mifflin–St Jeor BMR, a configured activity factor, an explicitly requested weekly weight-change rate, deterministic deficit/surplus clamps, and protein/fat ranges. The structured Nutrition Agent receives these validated metrics and is not permitted to calculate or expand them itself.

`nutrition_target_proposal` performs calorie-neutral macro reconciliation only. It checks the active target against `4 × protein + 4 × carbohydrates + 9 × fats`, produces the smallest permitted macro correction, and validates the proposal with versioned deterministic guardrails. It does not infer a new calorie target from observed eating behaviour.

A proposal is never applied during generation. Confirmation requires a separate authenticated request with an idempotency key. The backend reloads the persisted run, verifies immutable snapshots, reruns the guardrail, and applies the result through `SyncService`.

## Safety and Recovery Coach

- `POST /v1/coach/safety/runs`
- `GET /v1/coach/runs/:runId`

Supported request type:

- `safety_recovery_review`

This endpoint is deterministic and does not call a model provider. It reads active self-reported limitations and recent recovery check-ins, persists an immutable context without raw notes, and runs the versioned Safety Recovery Readiness Worker.

Possible readiness states:

- `ready`;
- `modify`;
- `needs_input`;
- `blocked`.

A hard block occurs only when an active limitation is explicitly marked `pause_training`. Movement-specific restrictions are returned as typed exclusions rather than globally blocking all training. Recovery signals can only reduce the recommended load multiplier. Automatic application is never approved.

## Combined Coach review

- `POST /v1/coach/combined/runs`
- `GET /v1/coach/runs/:runId`

Supported request type:

- `combined_review`

The Combined Orchestrator starts the existing deterministic Strength session review, Nutrition review, and Safety Recovery review in parallel with stable child idempotency keys. It stores only child run references and terminal statuses in the parent context, then executes a separate versioned final guardrail.

Final status priority is `blocked → needs_input → modify → ready`. Only an explicit Safety hard block can produce `blocked`; incomplete Strength, Nutrition, or recovery inputs produce `needs_input`. A Safety load reduction produces `modify`. Partial but usable nutrition coverage is retained as a warning. Combined output never approves automatic application and does not create a confirmable proposal.

Capability schema v6 advertises the read-only Combined review after the strict mobile v6 parser and capability-gated UI were merged. `combined.automaticApplication` is permanently false for this contract.

## Structured model provider

The provider-neutral structured subagent runtime supports a server-only OpenAI-compatible adapter behind a feature flag. With no configured provider, structured strategy requests return typed provider-unavailable results while all deterministic reviews continue to work.

## Social proactive text moderation

- `GET /v1/social/capabilities`
- pre-publication gates on workout captions, comments, usernames, display names, and bios

Social moderation is a separate backend domain module and does not route through Coach orchestrators or Coach run contracts. A provider returns strict versioned category signals; the deterministic `social-text-v1` TypeScript policy worker makes the final `allow | review_required | reject` decision.

Migration `0023_social_content_moderation_runs` stores privacy-safe audit metadata, content hashes, bounded provider/model identifiers, category signals, decisions, attempts, latency, and terminal states. It does not store raw Social text, raw provider payloads, prompts, or chain-of-thought.

`review_required` is currently a typed non-public result. A failed display-name or bio revision does not replace the previously approved profile. Comment creation and notification remain atomic.

Production enforcement is disabled by default with `SOCIAL_CONTENT_MODERATION_ENFORCEMENT_ENABLED=false`. Source completion does not apply the migration to production, configure provider credentials, or activate the provider. See [the architecture document](docs/architecture/social-content-moderation.md) for rollout variables and failure semantics.

## Foods

- `GET /foods/search?q=`
- `GET /foods/autocomplete?q=`
- `GET /foods/barcode/:barcode`
- `POST /foods/barcode/:barcode/custom`
- `GET /foods/:id`

Food database integrations are backend-proxied. FatSecret credentials must live only in backend environment variables:

- `FATSECRET_CLIENT_ID`
- `FATSECRET_CLIENT_SECRET`
- `FATSECRET_SCOPE`
- `FATSECRET_TOKEN_URL`
- `FATSECRET_API_BASE_URL`

`.env` is local/server-only and must not be committed. When any required FatSecret setting is missing, the API boots with the local fixture provider only. Do not expose FatSecret credentials to the Expo app, do not return raw FatSecret responses to mobile clients, do not redistribute FatSecret as a standalone database, and do not cache FatSecret data permanently unless the applicable terms allow it. FatSecret attribution metadata must be preserved and displayed where applicable.
