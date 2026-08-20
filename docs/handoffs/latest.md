# Latest Handoff

Updated: 2026-08-20

Exact source, migrations, tests and Git history override prose if this handoff becomes stale.

The canonical detailed backend baseline is [`../project-context.md`](../project-context.md). This handoff contains the restart checkpoint and next-action boundaries.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- current backend `main` before the active P18-E package: `d705457ae36147bb65f110266da2dbceb880cc98` (#295);
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`;
- active P18-E backend PR: #296;
- active P18-E mobile PR: `ivangemini/smart-fitness-app` #794.

Phase 18 dependency baseline:

- P18-A canonical persistence/published reader merged through backend #285;
- P18-B hardened provider-neutral editorial orchestration merged through backend #290;
- P18-C mobile Library/reader merged through mobile #793;
- P18-D exact-version eligible quiz-bank/evaluation authority merged through backend #294;
- P18-E runtime is the active dependency gate.

Independent backend #295 also merged Admin v4 read-only Social and Delivery & Sync operational surfaces. The P18-E rebase preserves those routes, privacy boundaries and current-main source while adding learning state.

## Active work — P18-E learning state

Backend branch:

`codex/phase18-learning-state-v2-2026-08-20`

Backend #296 implements:

- dedicated `knowledge_learning_states` persistence keyed to authenticated account + exact article version;
- account-deletion cascade while canonical Knowledge remains service-shared;
- authenticated learning-state list/get, idempotent mark-read and server-authoritative quiz-evaluate routes;
- durable `read`/`understood` evidence and derived `refresh_useful` when a newer eligible version exists;
- complete reviewed quiz-bank coverage before `understood` may be persisted;
- stale/unavailable version rejection;
- data-access export/privacy coverage;
- permanent PostgreSQL CI migration/replay/deletion coverage.

The package was rebuilt as a dependency-clean squash on exact backend #295 main after that independent Admin v4 package merged. The rebased head proved Backend PostgreSQL CI and Account Deletion Receipt CI green. Ordinary Backend CI then exposed a TypeScript narrowing failure in the eligible quiz-bank evaluation path: a nullable prepared bank property was captured inside the answer-evaluation closure even after the surrounding guard.

The final repair narrows the validated quiz bank into a stable local before the closure and also closes a separate P18-E export-contract gap found during static audit. The Knowledge subject-access projection is now schema v2 and preserves the exact historical article/version completion evidence while also exporting the current derived informational state. In particular, an older exact version may retain `understood` evidence while its current state is exported as `refresh_useful`, with the latest eligible article-version identity/version and deterministic refresh reason. Internal revision metadata and hidden answer keys remain excluded.

Current-state export derivation reuses `KnowledgeLearningStateService` with `KnowledgeReadRepository` and `KnowledgeLearningStateRepository` constructed on the same existing snapshot database used by the shared data-access export builder. This keeps publication eligibility and refresh derivation aligned with the learning API and preserves the existing repeatable-read/read-only snapshot boundary instead of adding an out-of-snapshot read or a second publication rule.

Regression coverage now includes the ninth candidate export surface and verifies that `refresh_useful` does not relabel retained completion evidence onto a newer version. Final acceptance requires Backend CI, Backend PostgreSQL CI and Account Deletion Receipt CI all green on the exact repaired PR head.

Mobile #794 implements the corresponding account-partitioned client/cache/retry/Reader surface and previously passed exact-head Mobile CI at `9c31862a3a8bfde21a234bdd810de4babcbda340`. Do not merge it before backend #296 is merged/stable; re-check it against current mobile `main` first.

## P18-E invariants to preserve

- backend owns canonical durable learning state and quiz correctness;
- mobile never receives or infers hidden canonical answer keys;
- read evidence may be retried idempotently; quiz attempts are not generically queued/scored offline;
- queued read transport is not optimistic canonical state;
- learning state is separate from private fitness `AppState` synchronization;
- account switch/logout must not cross-contaminate cached private learning state;
- export preserves historical exact-version evidence and separately reports the current informational state;
- reading/quiz completion never mutates workouts, nutrition, goals, Labs, recovery or safety;
- no Knowledge gamification;
- no deployment, provider activation, production migration or credential change is authorized by source completion.

## Immediate continuation

1. Validate the repaired exact head of backend #296 with Backend CI, Backend PostgreSQL CI and Account Deletion Receipt CI.
2. Merge #296 only if all required exact-head gates pass and current `main` has not advanced underneath it; otherwise rebuild/rebase from exact current `main` first.
3. Re-check mobile #794 against current mobile `main`; merge only after the backend dependency is stable and its exact validated head remains mergeable.
4. Start P18-F from exact current `main` after P18-E merge, following the reviewed Coach → Learn authority contract:
   `typed deterministic finding → versioned allowlisted rule → publication-eligible exact article/version → deterministic ranking/dedupe/suppression`.
5. Do not integrate P18-F into a host surface until a trustworthy backend finding identity exists. Local mobile Proactive Coach insight kinds are not silently upgraded into trusted backend finding codes.

## P18-F first-package constraints

The first implementation package should remain deterministic/provider-neutral and include:

- strict versioned finding/mapping/recommendation contracts;
- active/deprecated rule compatibility;
- exact publication-eligible article-version resolution;
- deterministic ranking/tie-break and duplicate collapse;
- P18-E learning-state suppression/revisit semantics;
- fail-closed unknown/deprecated/model-invented finding behavior;
- Tier-3/Labs human-review boundary preservation;
- no model article-selection authority;
- no cross-domain mutation.

If current backend source has no reviewed typed finding authority suitable for runtime attachment, implement the reusable strict P18-F selector boundary first and keep P18-G host integration blocked rather than fabricating provenance.

Reference surfaces:

- canonical baseline: [`../project-context.md`](../project-context.md);
- API inventory: [`../api-reference.md`](../api-reference.md);
- data model: [`../data-model.md`](../data-model.md);
- Knowledge architecture index: [`../architecture/README.md`](../architecture/README.md).
