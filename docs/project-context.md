# Smart Fitness Backend Project Context

Updated: 2026-08-12

## Purpose

This repository provides the production server authority for Smart Fitness.

Repositories:

- backend: `ivangemini/smart-fitness-backend`;
- mobile: `ivangemini/smart-fitness-app`;
- production API: `https://api.peptonio.com`.

This file is stable orientation context. Mutable execution state belongs in `docs/current-status.md`. The canonical cross-repository roadmap is mobile `docs/implementation-plan.md`.

## Stack and layering

Stack:

- Node.js 22;
- TypeScript;
- Fastify;
- PostgreSQL 16;
- Drizzle ORM;
- Zod;
- Pino;
- Vitest;
- Docker Compose and Caddy for production composition.

Dependency direction:

```text
routes
→ application/services
→ repositories
→ PostgreSQL / Drizzle
```

Providers are isolated behind typed adapters. Routes do not contain SQL, prompts, or business calculations.

## Backend authority

The backend owns:

- authentication, sessions, devices, and account ownership;
- authoritative synchronized revisions, tombstones, conflicts, and idempotency;
- Coach context, orchestration, validation, persistence, and confirmation;
- provider credentials and external-provider calls;
- server-authoritative Social and managed-media domains;
- account deletion authority and durable recovery receipts;
- technical data inventory, retention contracts, and export-source policy.

The backend must not trust ownership identifiers from client payloads.

## Synchronization

Revisioned synchronization exists for:

- weight history;
- completed workout sessions and sets;
- workout templates;
- food entries;
- nutrition targets;
- fitness profiles;
- user limitations;
- recovery check-ins;
- body measurements;
- training programs;
- custom exercises;
- meal templates;
- Nutrition library items.

Each entity has an explicit contract, repository behavior, ownership boundary, revision semantics, idempotency behavior, tombstone handling, and tests.

Source-level conflict and retry hardening is complete for current contracts. Physical standalone-runtime and real second-device validation remain operational evidence tasks.

## AI Coach

Required architecture:

```text
Fastify endpoint
→ Orchestrator
→ typed specialized Subagents
→ deterministic TypeScript Workers / Validation
→ Output Engine
→ PostgreSQL / Drizzle
```

Implemented categories:

- Nutrition review and strategy;
- Strength review and strategy;
- Safety & Recovery;
- Combined Review;
- Combined Proposal with effective Safety-capped Strength;
- explicit confirmation and application boundaries;
- run history, provenance, trust state, and privacy-safe coverage.

Deterministic workers own authoritative calculations and hard safety limits. Models may interpret validated facts but cannot override deterministic workers.

Provider-backed execution is feature-gated and server-only. Disabled or unavailable remains the safe default. Hidden chain-of-thought is never persisted.

## Privacy and lifecycle

The backend contains technical source controls for:

- account-linked data inventory;
- operational retention classification;
- account deletion and deletion-receipt recovery;
- analytics and consent activation blockers;
- data-access export source classification;
- disabled-by-default export preparation and route composition;
- durable attempt limiting;
- ownership-safe allowlisted projections.

These controls do not by themselves prove provider deletion, backup expiry, CDN invalidation, worker scheduling, deployed route activation, secure export delivery, or legal compliance.

## Social and managed media

Social and managed-media data are server-authoritative and separate from private revisioned sync.

Moderation, classifier, OCR, storage, CDN, email, and model integrations remain provider- and environment-dependent. Raw provider payloads, secrets, private object keys, hidden prompts, and hidden reasoning must not cross public contracts.

## Documentation hierarchy

Use this order when statements conflict:

1. exact code, migrations, schemas, tests, and current Git history;
2. mobile `docs/implementation-plan.md`;
3. backend `docs/current-status.md`;
4. focused architecture, privacy, operations, security, and deployment documents;
5. `docs/project-context.md`;
6. README and historical PR descriptions.

Permanent agent rules belong in `AGENTS.md`. The latest continuation checkpoint belongs in `docs/handoffs/latest.md`.

## Change discipline

A pull request that changes supported entities, routes, architecture, data ownership, privacy classification, roadmap state, operational blockers, or deployment boundaries must update the corresponding documentation in the same change.

Do not create generic duplicate overviews when a focused canonical document already exists. Update `docs/architecture/README.md` when architecture documents are added, renamed, superseded, or removed.
