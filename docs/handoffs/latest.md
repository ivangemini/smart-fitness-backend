# Latest Handoff

Updated: 2026-08-20

Exact source, migrations, tests and Git history override prose if this handoff becomes stale.

The canonical detailed backend baseline is [`../project-context.md`](../project-context.md). This handoff contains the restart checkpoint and next-action boundaries.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- current verified backend `main`: `71598d6c501a1b49b5073b57738a9576f7eb58b1` (#296);
- routine CI: `[self-hosted, linux, x64, hermes-backend-ci]`;
- active consolidated admin PR: #305;
- independent Knowledge PRs: #306 and #307 remain open at this checkpoint.

Phase 18 dependency baseline:

- P18-A canonical persistence/published reader merged through backend #285;
- P18-B hardened provider-neutral editorial orchestration merged through backend #290;
- P18-C mobile Library/reader merged through mobile #793;
- P18-D exact-version eligible quiz-bank/evaluation authority merged through backend #294;
- P18-E account-scoped learning state merged through backend #296 and is now part of backend `main`.

## Active work — Admin v5-v12 integration

Backend PR: #305 — `feat(admin): consolidate read-only operations v5-v12`.

Branch:

`codex/admin-v5-v12-integration-2026-08-20`

Current code head before this documentation-only checkpoint update:

`fe3e0e39ea28c83520d107fd9a8c0b3fbb7d7a7d`

The integrated package adds:

- Product Analytics with bounded aggregate adoption/activation signals;
- an Operations Center over existing privacy-safe operational queues;
- count-only account support detail;
- server-side User Directory activity filters applied before pagination;
- Catalog & Cache aggregate completeness/freshness telemetry;
- Social media-governance lifecycle and review/cleanup/legal-hold counts;
- Security & Access aggregate session/device/password-reset hygiene;
- expanded Delivery, Notifications & Sync aggregate telemetry.

The console remains read-only and preserves the browser → Next.js BFF → backend boundary. New operational DTOs exclude private workout/nutrition/Coach/Labs/Social content, notification contents and identifiers, push tokens, reset/refresh hashes, media object keys, provider payloads and other sensitive per-user evidence.

## Security and dependency hardening

The same PR now carries dependency and BFF lifecycle hardening required by validation:

- root `package-lock.json` refreshed by npm with patched `find-my-way` and `fast-uri`;
- stable Drizzle tooling is forced onto patched `esbuild 0.25.12` rather than taking a risky Drizzle v1 RC migration merely to silence the deprecated `@esbuild-kit/*` chain;
- `admin-console/package-lock.json` is committed, so admin validation uses deterministic `npm ci`;
- permanent Backend CI gates both production-only and full npm audits for backend and admin-console dependency graphs;
- both dependency graphs produced zero-vulnerability audit evidence when the committed locks were generated;
- all temporary diagnostic jobs and temporary Actions write permissions were removed before final validation.

A BFF lifecycle audit found and fixed a concrete session bug. The access cookie and backend access token both normally expire after 15 minutes while the refresh cookie/token normally live for 30 days. The old wildcard admin BFF rejected requests immediately when the access cookie was absent, so it never reached its own refresh flow after normal browser expiry. The current code attempts one bounded refresh when the access cookie is absent or the backend rejects it with 401, rotates both cookies on success, clears them on invalid/forbidden refresh authority, and preserves them across transient upstream-unavailable failures.

Permanent regression coverage prevents restoration of the old `!accessToken || !refreshToken` early-rejection boundary.

## Validation checkpoint

The exact code head `fe3e0e39...` has:

- a READY Vercel preview for the `admin-console` root;
- successful Next.js production compilation;
- successful TypeScript validation;
- successful 21/21 static-page generation;
- successful exact-head Account Deletion Receipt CI.

Backend PostgreSQL CI and Backend CI remain required authoritative Hermes gates. Do not convert ordinary queueing into a hosted fallback: the Hermes runner has continued to execute repository jobs and therefore is not demonstrated offline.

If a gate fails, inspect the concrete failing step/log and repair only the demonstrated issue. Avoid extra pushes while a useful exact-head run is alive.

## Production boundary

Do not merge #305 without explicit production authorization. The repository's Vercel integration automatically creates the admin production deployment when this backend/admin branch lands on `main`. Source validation, preview readiness or PR readiness does not authorize that activation.

Also do not perform:

- manual backend deployment;
- manual Vercel production deploy/activation;
- production migration execution;
- credential or allowlist changes;
- provider activation.

## Independent Knowledge work

Backend #306 is an open deterministic Coach → Learn selector package. It must keep typed trusted finding provenance, versioned allowlisted mappings, exact publication-eligible article/version selection and fail-closed unknown/deprecated/model-invented identities. P18-G host integration stays blocked until a trustworthy backend finding-code authority exists.

Backend #307 is an open reviewed learning-path package. It remains shared curriculum/navigation rather than private progress authority; P18-E remains the account-owned learning-evidence authority. No XP, streak, rank, badge, leaderboard or reward loop belongs in this domain.

Do not stack #305 onto #306/#307 or vice versa merely because the work is concurrent. Sync only when current `main`, overlapping documentation or a real contract dependency requires it.

## Immediate continuation

1. Complete Backend PostgreSQL CI and Backend CI for the #305 code head.
2. Re-check exact current `main`, #305 mergeability and review threads after both gates finish.
3. If `main` is unchanged and required gates are green, mark #305 ready for review; do not merge it without explicit production authorization.
4. If `main` advanced, sync/rebuild #305 from that exact baseline, preserve both Admin and Knowledge inventories and revalidate any changed code.
5. Continue independent Phase 18 work only from its correct dependency baseline; do not weaken Knowledge publication, learning-state or finding-provenance authority to accelerate integration.

Reference surfaces:

- canonical baseline: [`../project-context.md`](../project-context.md);
- current status: [`../current-status.md`](../current-status.md);
- API inventory: [`../api-reference.md`](../api-reference.md);
- data model: [`../data-model.md`](../data-model.md);
- Knowledge architecture index: [`../architecture/README.md`](../architecture/README.md).
