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
- Vitest
- ESLint
- Prettier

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
- `GET /v1/auth/me`
- `GET /v1/user`
- `PATCH /v1/user`

## Synchronization

- `POST /v1/sync/push`
- `POST /v1/sync/pull`
- `GET /v1/sync/status`

The sync layer is a foundation and is being expanded one entity type at a time. Do not assume every mobile `AppState` entity is already synchronized.

## Deterministic Strength Coach

- `POST /v1/coach/strength/runs`
- `GET /v1/coach/runs/:runId`

The current strength coach is a deterministic mock pipeline rather than an LLM integration. A run persists the lifecycle `queued → running → completed/rejected/failed` in `coach_runs`. Its immutable strength context is stored in `coach_runs.context_snapshot`, while completeness, metrics, proposal, and guardrail worker executions are audited in `coach_agent_runs`.

Supported request types:

- `session_review`
- `next_workout_proposal`

The request may include `requestedSessionId`, `historyLimit` from 1 to 20, and an `idempotencyKey`. Strength context is built from completed normalized workout sessions and sets. Apply migration `0004_coach_runs` before using these endpoints.

## Deterministic Nutrition Coach

- `POST /v1/coach/nutrition/runs`
- `POST /v1/coach/runs/:runId/confirm`
- `GET /v1/coach/runs/:runId`

Supported request types:

- `nutrition_review`
- `nutrition_target_proposal`

`nutrition_review` calculates deterministic intake, completeness, target-comparison and protein-per-kilogram metrics from synchronized records.

`nutrition_target_proposal` currently performs calorie-neutral macro reconciliation only. It checks the active target against `4 × protein + 4 × carbohydrates + 9 × fats`, produces the smallest permitted macro correction, and validates the proposal with versioned deterministic guardrails. It does not infer a new calorie target from observed eating behaviour.

A proposal is never applied during generation. Confirmation requires a separate authenticated request with an idempotency key. The backend reloads the persisted run, verifies the target ID and revision snapshot, reruns the guardrail, and applies the result through `SyncService`. Direct writes from a coach route to `nutrition_targets` are not allowed. A stale target or sync conflict returns a typed `409` response rather than overwriting newer data.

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
