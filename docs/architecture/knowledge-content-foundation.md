# Knowledge Content Foundation

Updated: 2026-08-19

## Scope

This document defines the backend Phase 18 P18-A foundation for canonical educational content. It complements the cross-repository product contract in mobile `docs/architecture/phase18-knowledge-learning-system.md`.

P18-A starts provider-neutral. It establishes domain contracts and deterministic publication eligibility before adding persistence, public read APIs, editorial model providers or end-user mobile surfaces.

## Domain direction

The backend will be the canonical authority for shared Knowledge content:

- stable concepts;
- stable articles;
- immutable/versioned article bodies;
- reviewed bibliographic sources;
- factual claims linked to source records;
- risk/review metadata;
- article-version-linked quiz items;
- publication state.

Canonical shared Knowledge content never contains private user evidence.

## Current first source package

Module: `src/modules/knowledge/`.

Initial contracts:

- `KnowledgeConcept`;
- `KnowledgeSource`;
- `KnowledgeClaim`;
- `KnowledgeArticleVersion`;
- `KnowledgeQuizItem`.

All trust-boundary structures use strict/versioned Zod schemas under `knowledge-v1`.

The first deterministic worker is `evaluateKnowledgePublication()`.

It fails closed when the article package is not sufficiently reviewed/evidence-linked, including:

- article not approved;
- Tier-3 article lacks human review;
- no article claims;
- claim not approved;
- referenced source missing or not allowlisted;
- no quiz items;
- quiz not approved;
- quiz references missing/unapproved claims;
- quiz correct-option identity is invalid;
- Tier-3 quiz lacks required human review.

## Publication authority

A model/provider never publishes content directly.

Future flow:

`editorial source/evidence records → provider-neutral draft generation → extracted claims → independent verification → review state → deterministic publication gate → explicit publication action`

The publication action must remain an explicit backend/editorial mutation with audit/version semantics. It must not be reachable from an end-user Coach request.

## Quiz boundary

V1 quiz items are single-select and require exactly four unique option IDs plus one correct option ID that references one of those options.

Quiz items must reference:

- exact `articleVersionId`;
- one or more concept IDs;
- one or more claim IDs.

Question correctness is not established merely because a model emitted an answer key. P18-D will add stronger semantic/question-bank validators before user-facing quiz release.

## Risk tiers

- `tier_1`: low-risk fitness education;
- `tier_2`: nutrition, supplements, recovery/body-composition material requiring stronger review;
- `tier_3`: Labs/medical-adjacent education requiring human review before publication.

Risk tier does not authorize diagnosis, treatment, prescribing or medication/supplement dosing.

## Data ownership

Canonical content is shared backend content, not private revisioned fitness sync state.

Before persistent tables are added, P18-A must define:

- stable identity and uniqueness rules;
- immutable article-version semantics;
- editorial ownership/authorization;
- source/claim deletion/deprecation semantics;
- public/published read projection;
- private editorial fields excluded from mobile DTOs;
- technical data inventory classification;
- export/retention policy for future user learning state separately from shared content.

Do not place shared Knowledge content in mobile `AppState` sync.

## API direction

The first public/mobile API should be read-only and publish-state filtered. Unpublished drafts, internal review notes, provider metadata and editorial diagnostics must remain server-internal.

Expected future read shapes include:

- bounded published article list/search;
- published article detail by stable article/version identity;
- article source summary;
- validated quiz items for that exact published version.

Do not expose raw source/provider ingestion payloads.

## Provider boundary

P18-A requires no model provider.

P18-B may introduce a provider-neutral editorial client, but provider SDK/model IDs/prompts must remain outside domain contracts and routes. Structured outputs require strict validation and bounded retry.

No end-user mobile call may directly reach a model/search/evidence provider.

## User-data boundary

Private user evidence is excluded from canonical article/claim/source/quiz records.

Future Coach→Learn relevance may combine:

- a typed Coach finding;
- an allowlisted content mapping;
- a bounded relevance explanation.

That does not make private Coach evidence part of the shared content record.

## No-gamification rule

Knowledge learning state is informational only. The backend must not add Knowledge XP, levels, streaks, badges, leaderboards, rank or punishment mechanics.

Any existing Companion character XP is a separate product contract and must not be reused for Knowledge progress.

## P18-A next step after contract CI

After the initial `knowledge-v1` domain/publication package passes exact-head Backend CI:

1. design relational tables/indexes and immutable version uniqueness;
2. update `docs/data-model.md`, privacy inventory and migration plan;
3. implement repositories with published/editorial projections;
4. expose minimum read-only published-content API;
5. update `docs/api-reference.md` and documentation-reference tests;
6. only then allow mobile P18-C to depend on the read contract.

No schema migration should be deployed merely because it exists in source; migration/deployment remains a separate operational action.
