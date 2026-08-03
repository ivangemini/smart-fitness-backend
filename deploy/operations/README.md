# Operations Templates

Files in this directory are source-prepared operational contracts. They are not
executable deployment tools and do not authorize environment changes.

Current template:

- `provider-rollout-order.template.json` defines the required rollout and rollback
  phase order, evidence gates, and external-authorization boundaries.

Rules:

- keep repository templates placeholder-only and secret-free;
- select exactly `staging` or `production` in the external change record;
- record exact green mobile and backend SHAs before execution;
- do not commit a filled environment-specific copy;
- do not add provider credentials, signed URLs, infrastructure identifiers, user
  content, or raw provider evidence;
- use `docs/operations/provider-rollout-and-rollback.md` as the human-readable
  runbook;
- require separate authorization for migrations, deployment, worker scheduling,
  provider changes, capability enablement, and rollback execution.
