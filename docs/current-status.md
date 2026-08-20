# Smart Fitness Backend Current Status

Updated: 2026-08-20

Exact code, migrations, tests and current Git history override this checkpoint if it becomes stale.

The canonical detailed backend baseline is [`docs/project-context.md`](project-context.md). This file records the short current checkpoint, material deltas and active gates.

## Checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- current `main` before the active P18-E package: `d705457ae36147bb65f110266da2dbceb880cc98` (#295);
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`;
- canonical cross-repository roadmap: mobile `docs/implementation-plan.md`.

A merge to `main` is source state only. It does not prove deployment, production migration execution, configured provider behavior, physical-device behavior, editorial publication or release activation.

## Current state

- **Coach questions:** authenticated read-only `/v1/coach/questions` uses minimal structured routing, minimized evidence and strict structured answers. Reviewed scopes include Strength, Nutrition, Safety/Recovery, confirmed structured Labs and bounded goal-progress evidence.
- **Labs / Push / Stories:** reviewed source/runtime preparation remains intact. Remaining provider/native/device/deployment evidence stays externally gated.
- **Admin v4:** backend #295 is merged. The private read-only admin surface now includes privacy-safe Social and Delivery & Sync operational views without exposing user text, report evidence, push tokens/content, device identifiers, synchronization payloads or conflict payloads.
- **Phase 17:** first reviewed Goals & Planning scope remains source/CI-complete.
- **Phase 18 P18-A:** canonical relational Knowledge persistence, immutable localized versions and authenticated fail-closed published reader merged through backend #285.
- **Phase 18 P18-B:** provider-neutral hardened editorial orchestration merged through backend #290; it remains preparation only and does not activate a provider or publish content.
- **Phase 18 P18-C:** mobile Library/reader merged through mobile #793.
- **Phase 18 P18-D:** hardened exact-version eligible quiz-bank authority and server-only answer evaluation merged through backend #294.
- **Phase 18 P18-E:** active. Backend #296 adds dedicated account-owned learning evidence and authenticated exact-version learning/read/quiz-evaluation routes; mobile #794 adds the strict client/cache/retry/Reader integration and already passed exact-head Mobile CI. Mobile merge remains dependency-gated on backend #296.
- **Phase 18 P18-F/G/H:** architecture contracts are reviewed. Runtime remains downstream of stable P18-E; P18-F is the next autonomous source package after P18-E merges.

## P18-E active package

Backend PR: #296 — `feat(knowledge): add account-scoped learning state`.

Branch: `codex/phase18-learning-state-v2-2026-08-20`.

The package adds:

- `knowledge_learning_states` as a dedicated account-owned exact-version Knowledge domain, outside private revisioned fitness `AppState` sync;
- authenticated list/get/mark-read/quiz-evaluate routes scoped from the current authenticated account;
- `unseen | read | understood | refresh_useful` projections derived from durable positive evidence plus current publication eligibility;
- replay-safe/idempotent read evidence across devices;
- backend-authoritative complete canonical quiz-bank evaluation with `understood` recorded only after a complete correct submission;
- fail-closed stale/unavailable article-version writes;
- account-deletion cascade without deletion of shared canonical Knowledge;
- account data-access export projection that preserves the exact historical article/version completion evidence while also exporting the current derived state, including `refresh_useful` and latest-version metadata, without exposing hidden answer keys or internal revision metadata;
- PostgreSQL migration/replay/deletion coverage under the permanent CI workflows.

The package was rebased/squashed onto backend `main` #295 after that independent Admin v4 change merged. P18-E runtime files preserve the reviewed authority boundaries; overlapping API/status/handoff documentation retains both Admin v4 and P18-E state.

A final P18-E repair also narrows the prepared eligible quiz bank before answer-evaluation closures, composes export state derivation through the same `KnowledgeLearningStateService` inside the existing shared repeatable-read export snapshot, and adds regression coverage for the ninth candidate export loader plus historical `understood` evidence currently surfaced as `refresh_useful`. Final acceptance still requires all required exact-head backend gates green.

## P18-E authority boundaries

- backend is authoritative for durable learning evidence and canonical quiz evaluation;
- account ownership comes from authentication, never a client-supplied user/account id;
- exact article-version identity is preserved;
- hidden quiz answer keys remain backend-only;
- quiz attempts are not an offline-scored or generic retry domain;
- mobile may queue bounded idempotent read completion, but queued transport is not canonical read/understood state until the backend confirms it;
- learning state is informational only: no XP, levels, streaks, badges, ranks, leaderboards, reward currency or punishment mechanics;
- reading/quiz completion never automatically mutates workouts, nutrition, goals, Labs, recovery or safety;
- no provider activation, deployment, production migration execution or credential change is implied.

## Next backend execution order

1. Validate the dependency-clean exact head of #296 with Backend CI, Backend PostgreSQL CI and Account Deletion Receipt CI.
2. Merge #296 only at that validated head.
3. Allow mobile #794 to merge only after the backend P18-E contract is merged/stable and its exact Mobile CI head remains valid against current mobile `main`.
4. Start P18-F from exact current backend/mobile `main`, not from a stale or stacked P18-E branch.
5. P18-F first runtime package must keep deterministic typed finding → versioned allowlisted mapping → publication-eligible exact article/version selection as authority; unknown/deprecated/model-invented finding identities fail closed.
6. P18-G integrates only into an already-authoritative Coach/report surface with trustworthy typed finding provenance. Do not reinterpret local mobile Proactive Coach insight kinds as backend finding codes.
7. Keep P18-H curriculum runtime downstream of stable reader/quiz/learning-state layers.

Reference surfaces:

- detailed baseline: [`docs/project-context.md`](project-context.md);
- API inventory: [`docs/api-reference.md`](api-reference.md);
- schema inventory: [`docs/data-model.md`](data-model.md);
- latest handoff: [`docs/handoffs/latest.md`](handoffs/latest.md).
