# Backend Agent Operating Guide

Updated: 2026-08-21

This is the operational companion to root `AGENTS.md`. Exact source, migrations, tests, current Git history, `docs/project-context.md`, focused architecture/security/privacy/operations documents, and the mobile canonical cross-repository implementation plan remain higher authority.

## Fast startup

From a backend checkout:

```bash
npm run agent:preflight -- --fetch
npm run agent:impact
npm run agent:graph -- --changed
npm run agent:validate -- --plan
```

Then inspect the smallest correct source working set before editing.

After implementation:

```bash
npm run agent:validate
```

Use `--full` when the changed path is not represented in the graph or when a full local backend validation is intentionally required.

## Commands

### Preflight

```bash
npm run agent:preflight
npm run agent:preflight -- --fetch
npm run agent:preflight -- --json
npm run agent:preflight -- --strict
```

Reports:

- branch and exact HEAD;
- `origin/main` comparison base;
- ahead/behind and ancestor state;
- dirty working tree;
- graph integrity;
- open PR visibility through `gh` when available;
- changed-file overlap with other open PRs.

`--fetch` performs a bounded read-only update of `refs/remotes/origin/main`.

### Impact

```bash
npm run agent:impact
npm run agent:impact -- --json
npm run agent:impact -- --files=src/routes/labs/index.ts,src/services/labs/example.ts
```

The classifier reports:

- source-of-truth domains;
- direct dependencies and dependents;
- API/security/privacy/provider/PostgreSQL/migration/release risk classes;
- mobile contract review requirements;
- local validation profiles;
- authoritative GitHub CI gates;
- production/deployment boundaries.

Unknown paths are fail-closed and return a non-zero status.

### Dependency graph

```bash
npm run agent:graph
npm run agent:graph -- --changed
npm run agent:graph -- --changed --json
npm run agent:graph -- --changed --dot
```

The graph is deliberately semantic rather than a generated import graph. It captures ownership and high-value dependency direction such as routes/services → repositories → schema/database and server-authoritative domains → mobile contract review.

### Validation

```bash
npm run agent:validate -- --plan
npm run agent:validate
npm run agent:validate -- --full
```

Targeted validation is selected from `config/agent-backend-graph.json`.

The command distinguishes local validation from authoritative merge gates. A local green result never substitutes for required Backend CI, Backend PostgreSQL CI, Account Deletion Receipt CI, production activation, provider configuration, migration execution, or deployment evidence.

## Graph authority

`config/agent-backend-graph.json` is an operational routing index, not an architecture source of truth. Update it when:

- a major source-of-truth domain moves;
- a new route/service/repository/schema family is introduced;
- validation or CI gate requirements materially change;
- cross-repository API ownership changes;
- a new deployment-sensitive surface is introduced.

Do not update it for ordinary leaf-file additions that remain covered by an existing path family.

## Command and CI wiring

Backend agent tooling has no new npm dependency. `package.json` exposes the stable `agent:*` command surface and ordinary Backend CI runs `npm run agent:check` as a permanent integrity gate.

The integrity guard verifies:

- required tooling entry points;
- graph structure and validation references;
- required npm command wiring;
- README/guide discoverability;
- the permanent Backend CI integrity step;
- explicit PostgreSQL and Admin deployment boundaries.

The ordinary `npm test` suite also discovers `scripts/agent-toolkit.test.mjs`, so classifier behavior is tested independently of the standalone integrity gate.

Do not add a duplicate PostgreSQL tooling step merely for symmetry. PostgreSQL CI remains selected by the repository's existing path-sensitive workflow; `agent:impact` reports when that authoritative gate is required.

## Cross-repository contract layer

The mobile repository owns the cross-repository execution plan and the client-side contract registry/check command. Backend `docs/api-reference.md` is source-checked against literal Fastify route registrations by backend tests.

The cross-repo checker composes these authorities:

```text
backend Fastify registrations
→ backend source-checked API inventory
→ mobile required API contract registry
→ mobile API consumers
```

Do not duplicate the full route inventory in this backend agent layer.
