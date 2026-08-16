# Operations Templates

Files in this directory are source-prepared operational contracts. They are not
executable deployment tools and do not contain environment credentials.

Current templates:

- `provider-rollout-order.template.json` defines the managed-media/password-reset
  rollout and rollback order;
- `push-delivery-rollout.template.json` defines the P14 push release, provider,
  device, isolation, privacy and rollback evidence record.

Rules:

- keep repository templates placeholder-only and secret-free;
- select exactly `staging` or `production` in the external change record;
- record exact green mobile/backend and rollback SHAs before execution;
- do not commit a filled environment-specific copy;
- do not add provider credentials, signed URLs, infrastructure identifiers, raw
  device tokens, user content or raw provider evidence;
- use `docs/operations/provider-rollout-and-rollback.md` for managed media and
  password reset;
- use `docs/operations/push-delivery-rollout.md` for P14 push delivery;
- capture `npm run push:delivery-readiness` output as the privacy-safe provider
  configuration preflight before enabling delivery;
- keep deployment, secret-store, provider-account and scheduler commands in the
  approved environment-specific tooling rather than committing them here.
