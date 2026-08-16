# Latest Handoff

Updated: 2026-08-16

Exact source, migrations, tests and Git history override prose if this handoff becomes stale.

The canonical detailed backend baseline is [`../project-context.md`](../project-context.md). This handoff contains the restart checkpoint and next-action boundaries.

## Restart checkpoint

- repository: `ivangemini/smart-fitness-backend`;
- latest merged runtime/source baseline: `c88410455fa9428724910bfc66da5846f7c4070a` (#254).

#254 merged the fail-closed Labs private-processing runtime: private storage + Gemini extraction composition, privacy-safe readiness, bounded worker entrypoints and rollout/rollback plumbing. Exact-head Backend CI, PostgreSQL CI and Account Deletion Receipt CI were green before merge.

## Reproduced environment blocker

Hermes runtime inspection found no distinct staging backend. The existing Compose deployment at `/root/smart-fitness-backend` is production, so Labs was correctly left disabled. No production migrations, provider activation, worker scheduling or user-data mutation was performed during that evidence pass.

The current package removes that topology blocker at source level by defining an isolated staging project:

- `deploy/docker-compose.staging.yml`;
- `deploy/staging.env.example`;
- `docs/operations/isolated-staging.md`;
- `npm run staging:config-check` isolation validation.

The staging backend is loopback-only, uses a dedicated PostgreSQL volume/network, has no Caddy or 80/443 listeners, and gets outbound provider/storage access through a separate egress network. Provider surfaces remain fail closed for initial boot.

## Invariants to preserve

- never copy `.env.production` wholesale into staging;
- use fresh staging-only DB/auth secrets;
- staging storage buckets/namespaces and provider credentials must be separate from production;
- PostgreSQL must not join the egress network or expose a host port;
- staging backend ingress remains loopback-only;
- initial boot keeps `LAB_PROCESSING_ENABLED=false`;
- extracted Labs values remain drafts until explicit confirmation;
- synthetic fixtures only for provider evidence;
- production data, volumes, environment files, credentials and schedulers remain untouched.

## Next work after merge

1. fast-forward Hermes to the merged staging topology;
2. create `/root/smart-fitness-staging.env` from the example with fresh generated staging secrets;
3. boot `docker compose -p smart-fitness-staging ...` with Labs disabled;
4. verify staging loopback `/health` and migration/startup success;
5. configure staging-only private storage + Gemini values and require readiness `ready=true`;
6. run exactly one Labs processing worker pass against a synthetic uploaded fixture;
7. capture redaction/error/lifecycle evidence before any scheduler is enabled.

Runbook: [`../operations/isolated-staging.md`](../operations/isolated-staging.md).
