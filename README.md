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

## Architecture

- Agent/development instructions: [AGENTS.md](AGENTS.md)
- AI Coach architecture: [docs/architecture/ai-coach.md](docs/architecture/ai-coach.md)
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
