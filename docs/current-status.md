# Smart Fitness Backend Current Status

Updated: 2026-08-19

Exact code, migrations, tests and current Git history override this checkpoint if it becomes stale.

The canonical detailed backend baseline is [`docs/project-context.md`](project-context.md). This file records the short current checkpoint, material deltas and active gates.

## Checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- current verified `main`: `eebca930893f3b2a5bcc4e2293873695d1bbb3c6` (#271);
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`;
- canonical cross-repository roadmap: mobile `docs/implementation-plan.md`.

## Current state

- **Coach questions:** authenticated read-only `/v1/coach/questions` uses minimal structured routing, minimized evidence and strict structured answers. Reviewed scopes include Strength, Nutrition, Safety/Recovery, confirmed structured Labs and bounded goal-progress evidence. #271 adds the `goal` scope/`goal_progress` intent and capabilities v13.
- **Labs:** private server-authoritative source/runtime preparation remains complete for reviewed contracts. Raw documents/extraction drafts stay outside ordinary Coach/model context. Configured-provider/device evidence remains externally gated.
- **Push:** source/CI complete for the reviewed provider-neutral architecture; configured APNs/FCM/device/deployment evidence remains externally gated.
- **Stories:** source/CI plus isolated backend route/auth/account-lifecycle staging evidence are complete; remaining work is mobile/physical-device/runtime evidence or reproduced defects.
- **Phase 17:** backend goal-aware question support is source/CI-complete through #271.
- **Phase 18 — Knowledge & Learning:** newly approved and active. P18-A provider-neutral Knowledge/content/evidence foundation is the current autonomous backend source priority.

## Phase 18 P18-A active work

Current workstream branch:

`codex/phase18-knowledge-foundation-2026-08-19`

The first package deliberately starts before database/API/provider composition:

- strict `knowledge-v1` Zod contracts for concepts, sources, claims, article versions and quiz items;
- article risk/review metadata;
- exact article-version/claim linkage for quiz items;
- four unique options + one referenced correct option in single-select v1;
- deterministic `evaluateKnowledgePublication()` gate;
- fail-closed rejection for unapproved article/claims, missing or non-allowlisted evidence, missing/unapproved quiz evidence, invalid answer identity and Tier-3 material without human review;
- backend-specific architecture documentation.

This package does **not** add a database migration, public route, model provider, article generation job or publication action. Those follow only after the domain/publication contract passes exact-head CI.

## Phase 18 permanent boundaries

- Knowledge content is shared backend-authoritative canonical content, not private fitness sync state.
- No Knowledge XP, levels, streaks, badges, leaderboards, competitive ranks or punitive mechanics.
- Canonical articles are generated/reviewed ahead of user consumption; model output alone never publishes.
- Material claims require reviewed source linkage.
- Quiz answer keys are version/claim linked and ambiguity fails closed.
- Tier-3 Labs/medical-adjacent educational content requires human review and remains non-diagnostic/non-prescriptive.
- Canonical shared article/source/claim/quiz records must not contain private user evidence.
- Future Coach→Learn selection uses typed findings + allowlisted content mappings.
- Reading/quiz completion never automatically mutates workouts, nutrition, goals, Labs, recovery or safety.
- Raw Labs documents/extraction drafts remain outside ordinary Knowledge generation/recommendation context.

Focused architecture: [`docs/architecture/knowledge-content-foundation.md`](architecture/knowledge-content-foundation.md).

## Phase 14 external evidence remains independent

The existing isolated Hermes staging topology and bounded evidence tooling remain valid. Remaining external prerequisites include:

1. staging-only HTTPS S3-compatible storage + Gemini material for configured Labs provider evidence;
2. staging-only APNs and/or FCM material for bounded Push provider evidence;
3. signed physical-device/native evidence for Push, Steps and Labs;
4. remaining mobile/device Stories evidence;
5. deliberate rollout/deployment only when separately warranted.

Phase 18 source work does not relax these provider/device/production boundaries.

## Next backend execution order

1. Validate the P18-A contract/publication package with exact-head Backend CI.
2. Design P18-A relational ownership/versioning and minimum read API before creating a migration: stable identities, immutable article versions, publication/deprecation semantics, editorial-only fields, published mobile projection and privacy/export classification.
3. Implement forward-safe schema/repositories/read API with `docs/data-model.md`, `docs/api-reference.md`, privacy inventory and documentation-reference tests updated in the same package.
4. Only after that boundary is stable, begin P18-B provider-neutral editorial generation/verification orchestration; provider activation remains separate.
5. Keep existing Phase 14 external evidence work independent and continue only when prerequisites exist.

Reference surfaces:

- detailed baseline: [`docs/project-context.md`](project-context.md);
- Knowledge foundation: [`docs/architecture/knowledge-content-foundation.md`](architecture/knowledge-content-foundation.md);
- API inventory: [`docs/api-reference.md`](api-reference.md);
- schema inventory: [`docs/data-model.md`](data-model.md);
- latest handoff: [`docs/handoffs/latest.md`](handoffs/latest.md).
