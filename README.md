# smart-fitness-backend

Production backend for `ivangemini/smart-fitness-app`.

Production API: `https://api.peptonio.com`.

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

## Documentation

Start with:

- [Agent instructions](AGENTS.md)
- [Agent operating guide](docs/agent/README.md)
- [Canonical backend baseline](docs/project-context.md)
- [Current status](docs/current-status.md)
- [Latest handoff](docs/handoffs/latest.md)
- [API reference](docs/api-reference.md)
- [Data model reference](docs/data-model.md)
- [Architecture index](docs/architecture/README.md)
- [Deployment](docs/deployment.md)
- [Disaster recovery](docs/operations/disaster-recovery.md)

The canonical cross-repository forward plan is maintained in mobile `docs/implementation-plan.md`.

Do not duplicate backend API/database/architecture documents in the mobile repository. `docs/project-context.md` is the single detailed backend baseline; status/handoff/roadmap files should link to it and carry only deltas/current actions.

## Scripts

```bash
npm run build
npm test
npm run dev
npm run lint
npm run format:check
npm run db:migrate
npm run start:production

npm run agent:check
npm run agent:preflight -- --fetch
npm run agent:impact
npm run agent:graph -- --changed
npm run agent:validate -- --plan
npm run agent:tooling:test
```

Agent tooling has no additional runtime dependencies. See `docs/agent/README.md` for ownership, impact, validation and exact-head CI semantics.

Schema changes require a forward-safe reviewed Drizzle migration. Migration execution outside CI and deployment remain explicit operational actions.

## Core architecture

```text
Fastify routes
→ application/services
→ repositories
→ PostgreSQL / Drizzle
```

Coach execution uses:

```text
Fastify endpoint
→ Orchestrator
→ typed specialized Subagents
→ deterministic TypeScript Workers / Validation
→ Output Engine
→ PostgreSQL / Drizzle
```

A monolithic LLM prompt is not accepted.

## API contracts

The complete current route inventory is [test-checked in `docs/api-reference.md`](docs/api-reference.md). Request/response validation remains source-owned by the route Zod/Fastify schemas.

Not every historical endpoint shares the same prefix: food proxy routes currently remain under `/foods/*`; most user/account domains are under `/v1/*`. Documentation must reflect source rather than silently renaming routes.

## Data model

The complete exported Drizzle schema inventory is [test-checked in `docs/data-model.md`](docs/data-model.md). Exact columns, constraints, indexes and relations remain defined by `src/schema/**/*.ts` and reviewed migrations.

## Ownership and provider boundaries

Ownership is derived from the authenticated session. User-owned queries and mutations must not trust ownership identifiers from client payloads.

Food, model, moderation, classifier, OCR, storage, email and push-provider credentials remain server-only. Provider-backed capabilities are configuration-gated and must fail closed when required dependencies are unavailable.

A merge to `main` is not deployment, provider activation, worker scheduling, native activation or production migration execution.
