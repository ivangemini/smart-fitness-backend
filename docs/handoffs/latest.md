# Latest Handoff

Updated: 2026-08-19

Exact source, migrations, tests and Git history override prose if this handoff becomes stale.

The canonical detailed backend baseline is [`../project-context.md`](../project-context.md). This handoff contains the restart checkpoint and next-action boundaries.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- current verified `main`: `eebca930893f3b2a5bcc4e2293873695d1bbb3c6` (#271);
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`.

#271 is the latest verified backend source checkpoint. It adds bounded `goal_progress` Coach question evidence and capabilities v13 on top of the previously merged question/Labs infrastructure.

## Active successor work — Phase 18

Phase 18 Knowledge & Learning is now explicitly approved in the canonical mobile roadmap.

Active backend workstream:

`codex/phase18-knowledge-foundation-2026-08-19`

P18-A first package scope:

- `src/modules/knowledge/contracts.ts` — strict `knowledge-v1` schemas for concepts, sources, claims, article versions and quiz items;
- `src/modules/knowledge/publication.ts` — deterministic fail-closed publication eligibility;
- focused tests for quiz structure and publication rules;
- `docs/architecture/knowledge-content-foundation.md` plus status/index updates.

No DB migration, route, provider/model call or publication action is part of this first package.

## Knowledge invariants to preserve

- canonical Knowledge content is shared backend authority, not private fitness revisioned sync state;
- no Knowledge gamification: no XP, levels, streaks, badges, leaderboards, ranks or punishment mechanics;
- published factual content is generated/reviewed ahead of end-user use;
- model/provider output alone never becomes published canonical content;
- every material claim has reviewed source linkage;
- quiz items bind to exact article versions and reviewed claims;
- single-select v1 uses exactly four unique option identities and one valid correct option;
- Tier-3 medical-adjacent/Labs educational content requires human review and never grants diagnosis/treatment authority;
- shared article/source/claim/quiz rows never contain private user evidence;
- raw Labs documents/extraction drafts remain outside ordinary Knowledge generation/recommendation context;
- future Coach→Learn recommendations use typed deterministic findings + allowlisted mappings;
- reading/testing never automatically mutates workouts, nutrition, goals, Labs, recovery or safety.

## Next work after first exact-head CI

1. if the contract/publication package passes, define the minimum P18-A relational design before migration creation:
   - stable concept/article/source identities;
   - immutable article-version uniqueness;
   - claim/source relationships;
   - quiz/article-version relationships;
   - publication/deprecation transitions;
   - editorial-only versus published DTO fields;
   - indexing/query bounds;
   - technical privacy/export classification;
2. add forward-safe Drizzle migration + repositories + published read API only after that design is documented;
3. update `docs/data-model.md`, `docs/api-reference.md`, privacy inventory and documentation-reference tests in the same persistent/API package;
4. then begin P18-B provider-neutral editorial draft/claim-verification orchestration;
5. do not activate a model/search/evidence provider merely because a provider-neutral interface exists.

## Existing Phase 14 external boundary

The isolated staging evidence already collected for Labs/Stories and the Push/Labs prerequisite probes remain valid. Remaining work still depends on external provider material or physical-device/native execution:

- staging-only HTTPS S3-compatible storage + Gemini material for Labs;
- staging-only APNs/FCM material for Push;
- signed physical-device Push/Steps/Labs evidence;
- remaining mobile/device Stories evidence.

Phase 18 does not relax production, credential, deployment, provider or physical-device controls.

Runbooks remain under [`../operations/`](../operations/). Focused Knowledge architecture: [`../architecture/knowledge-content-foundation.md`](../architecture/knowledge-content-foundation.md).
