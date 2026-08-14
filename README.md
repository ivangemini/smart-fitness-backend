# smart-fitness-backend

Production backend for `ivangemini/smart-fitness-app`.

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

Production API: `https://api.peptonio.com`.

## Documentation

Start with:

- [Agent instructions](AGENTS.md)
- [Project context](docs/project-context.md)
- [Current status](docs/current-status.md)
- [Latest handoff](docs/handoffs/latest.md)
- [Architecture index](docs/architecture/README.md)
- [Deployment](docs/deployment.md)
- [Disaster recovery](docs/operations/disaster-recovery.md)

The canonical cross-repository execution plan is maintained in the mobile repository at `docs/implementation-plan.md`.

## Scripts

```bash
npm run build
npm test
npm run dev
npm run lint
npm run format:check
npm run db:migrate
npm run start:production
```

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

## Authentication and account

Core routes include:

- `POST /v1/auth/register`
- `POST /v1/auth/login`
- `POST /v1/auth/refresh`
- `POST /v1/auth/logout`
- `DELETE /v1/auth/account`
- `GET /v1/auth/me`
- `GET /v1/user`
- `PATCH /v1/user`

Ownership is derived from the authenticated session. User-owned queries and mutations must not trust ownership identifiers from client payloads.

## Synchronization

Core routes:

- `POST /v1/sync/push`
- `POST /v1/sync/pull`
- `GET /v1/sync/status`

Ownership-safe revisioned synchronization exists for:

- weight history;
- normalized completed workout sessions and sets;
- custom workout templates;
- food entries;
- nutrition targets;
- fitness profiles;
- user limitations;
- recovery check-ins;
- typed body measurements;
- training programs;
- custom exercises;
- meal templates;
- account-scoped Nutrition library items.

Operations use entity revisions, idempotency keys, schema validation, tombstones, and explicit conflict handling.

## AI Coach

Implemented backend categories include:

- deterministic Nutrition review and metrics;
- structured Nutrition Strategy proposal and confirmation;
- deterministic Strength review and metrics;
- structured Strength Strategy proposal and confirmation;
- deterministic Safety & Recovery review;
- read-only Combined Review;
- Combined Proposal with effective Safety-capped Strength;
- separate explicit confirmation paths;
- persisted run history, provenance, trust state, and privacy-safe coverage.

Provider-backed execution is capability-gated and server-only. Deterministic reviews remain available when provider execution is disabled. Automatic application is prohibited.

Focused architecture:

- [AI Coach](docs/architecture/ai-coach.md)
- [AI Coach pipeline](docs/architecture/ai-coach-pipeline.md)
- [AI Coach delivery](docs/architecture/ai-coach-delivery.md)
- [Proposal confirmation](docs/architecture/coach-proposal-confirmation.md)
- [Safety and Recovery](docs/architecture/safety-recovery.md)

## Foods and external providers

Food database integrations are backend-proxied. Provider credentials remain in server environment variables and must never be exposed to Expo clients.

When a provider is unavailable or unconfigured, the capability must remain disabled, use an approved local fixture fallback where defined, or fail closed with typed errors. Raw provider responses must not be returned to mobile.

## Social and managed media

Social moderation and managed media are separate server-authoritative domains. They do not use private mobile `AppState` synchronization by default.

Provider-backed enforcement, storage, delivery, moderation, classifier, and OCR capabilities remain configuration- and deployment-dependent.

## Privacy, retention, deletion, and export

The repository contains source controls for:

- technical data inventory;
- operational retention contracts;
- account deletion and deletion receipts;
- fail-closed analytics and consent prerequisites;
- disabled-by-default data-access export preparation;
- bounded export-attempt limiting;
- ownership-safe allowlisted export projections.

Source capability does not imply deployment, route activation, archive generation, secure delivery, provider lifecycle proof, or legal approval.

## Deployment boundary

A merge to `main` is not deployment or production activation.

Do not execute or claim:

- backend deployment;
- production migration execution;
- provider or staging activation;
- worker scheduling;
- destructive production cleanup;
- credential or DNS changes;
- production activation;

unless directly authorized.
