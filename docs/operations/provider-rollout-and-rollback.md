# Provider Rollout and Rollback Order

## Status and authorization boundary

This runbook defines the source-prepared order for staging rehearsal and later
production rollout of managed media and password-reset delivery. It does not
authorize provider-account changes, secret changes, DNS changes, association-file
deployment, infrastructure creation, migration execution outside CI, backend
deployment, worker scheduling, real provider calls, capability enablement, native
builds, or production activation.

The machine-readable companion is
`deploy/operations/provider-rollout-order.template.json`.

A copied template remains non-executable until an authorized operator replaces
every required placeholder, records exact green mobile and backend SHAs, names the
rollout and rollback owners, confirms one target environment, and obtains the
required approvals.

## Non-negotiable invariants

- `staging` and `production` are separate targets with separate configuration,
  credentials, infrastructure, evidence, and approvals.
- Every mutating boundary repeats the target environment instead of inferring it
  from a host, directory, credential, shell, or deployment tool context.
- Production requires a completed staging rehearsal against the exact intended
  contracts and equivalent provider topology.
- `SOCIAL_MEDIA_UPLOADS_ENABLED=false` and
  `PASSWORD_RESET_DELIVERY_ENABLED=false` remain the initial rollout state.
- Provider credentials, configured adapters, and ready workers do not enable a
  product capability.
- Migrations precede the new backend version. The backend precedes worker startup.
  Workers and smoke evidence precede managed-media enablement.
- Enable one capability at a time and observe it before enabling another.
- Disable product capabilities before stopping workers or rolling back backend
  code.
- Data deletion, legal-hold removal, audit deletion, token clearing, and destructive
  down migrations are not rollback mechanisms.
- Evidence remains aggregate, bounded, privacy-safe, and free of credentials,
  signed URLs, object keys, raw identifiers, provider payloads, OCR text, and media.

## Required roles and records

Every rehearsal or rollout record must contain:

- target environment: exactly `staging` or `production`;
- change or release ID;
- exact green backend SHA;
- exact green mobile SHA and native build identity when the capability depends on
  a mobile build;
- database schema and migration inventory before execution;
- rollout owner;
- migration owner;
- rollback owner;
- active observer;
- approved maintenance and rollback windows;
- provider, storage, delivery, sender, and association readiness evidence;
- links to privacy-safe smoke and verification evidence.

The same person may fill more than one role only when the release policy permits
it. A rollback owner and observer must be available before the first mutation.

## Command boundary

This repository intentionally does not provide deployment, DNS, provider-account,
secret-store, worker-installation, or capability-enable commands. Those commands
are environment-specific and remain external.

Repository commands shown in existing documents are classified as follows:

| Command                                     | Classification                                             |
| ------------------------------------------- | ---------------------------------------------------------- |
| `npm run build`                             | Local/source build; non-destructive                        |
| production configuration loading/validation | Read-only validation when pointed at an explicit target    |
| `npm run social:media-worker-readiness`     | Read-only readiness manifest                               |
| `npm run db:migrate`                        | Mutating; requires separate authorization and exact target |
| `npm run start:production`                  | Mutating because it executes migrations before API start   |
| worker process or timer start               | Mutating operational action; external authorization        |
| capability flag change                      | Product activation action; external authorization          |

Never use `npm run start:production` as a preflight check. Its implementation
waits for PostgreSQL, runs `npm run db:migrate`, and only then starts the API.

An approved operational wrapper must fail closed unless the target environment,
change ID, exact SHA, and intended action are explicit. The wrapper must not print
secret values or dump the environment.

## Staging rehearsal order

Staging rehearsal is mandatory before production. It uses non-production accounts,
credentials, buckets or namespaces, sender identity, reset-link domain, database,
worker schedules, and mobile build.

### 1. Preflight

Confirm all of the following without changing infrastructure or product state:

1. the target is explicitly `staging`;
2. the backend and mobile SHAs are exact, green, and unchanged;
3. capability contract versions match the selected mobile source and build;
4. staging secrets exist only in the approved secret store;
5. storage and immutable-delivery policies match the source templates;
6. the Resend sender is verified and the exact reset-link route is hosted;
7. Apple AASA and Android Digital Asset Links files are hosted without redirect and
   match the selected build identifiers;
8. classifier, OCR, storage, delivery, and email quotas and regions are approved;
9. worker concurrency, leases, retry budgets, and process ownership are reviewed;
10. both product flags are still false and worker schedules are disabled;
11. rollout, migration, rollback, and observer roles are named;
12. backup, restore, and rollback evidence locations are ready.

Abort when any value is inferred, missing, stale, or inconsistent.

### 2. Migration approval

Before executing a migration:

1. inspect the exact migration inventory from the selected backend SHA;
2. confirm migrations are additive or otherwise forward-compatible;
3. record a database backup or snapshot and its restore owner;
4. prove the previous backend SHA is compatible with the post-migration schema;
5. designate one migration owner and one exact staging database target;
6. prohibit automatic down migration and destructive schema rollback;
7. define a forward-fix path when code rollback would not be schema-compatible.

The template does not authorize migration execution.

### 3. Migrations

An authorized environment-specific tool executes migrations once against the exact
staging database. It must repeat target confirmation immediately before execution.

Required evidence:

- migration exit status;
- applied migration inventory;
- schema validation result;
- repeated migration/idempotency result;
- no unexpected destructive statement;
- database target fingerprint recorded without credentials.

Stop before backend deployment on any failure or ambiguity.

### 4. Backend rollout with capabilities disabled

Deploy only the selected exact green backend SHA after migrations pass.

Required initial state:

```text
SOCIAL_MEDIA_UPLOADS_ENABLED=false
PASSWORD_RESET_DELIVERY_ENABLED=false
```

Verify:

- production-shaped configuration loads successfully for the staging target;
- `/health` succeeds;
- the privacy-safe capability contract reports the expected providers configured
  and ready but the product capabilities disabled;
- no provider name, credential, endpoint, bucket, user identifier, or raw error is
  exposed by the capability response;
- existing authentication, synchronization, Coach, Nutrition, Workout, and Social
  text-only paths remain healthy.

Do not enable either capability during backend deployment.

### 5. Worker readiness

With worker schedules disabled and `/etc/smart-fitness/workers.enabled` absent:

1. build the selected source;
2. run `npm run social:media-worker-readiness` in the explicitly targeted staging
   environment;
3. archive only the privacy-safe manifest;
4. verify required operations are ready;
5. review aggregate queue, failure-category, lease, retry, and recovery baselines;
6. confirm no user content, object key, signed URL, OCR text, provider payload, or
   secret appears in evidence.

Readiness does not start a worker and does not enable uploads.

### 6. Worker startup

After separate authorization, use the source-prepared order from
`docs/operations/social-media-workers.md`:

1. upload-expiry one-shot;
2. cleanup one-shot;
3. delivery-recovery one-shot;
4. moderation-recovery one-shot;
5. moderation processing;
6. derivative-delivery processing.

Start with the approved low staging concurrency. Observe aggregate exit status,
claim recovery, bounded provider attempts, and process-manager backoff before
proceeding. Do not add an in-process retry loop.

Cleanup and expiry may operate while public uploads are disabled. Their successful
execution alone is not managed-media activation evidence.

### 7. Pre-enablement verification

Capability enablement remains blocked until all applicable evidence exists.

For password reset:

- verified sender and exact owned HTTPS reset route;
- hosted Apple and Android association files matching the selected native build;
- real non-production delivery to approved test mailboxes;
- accepted-response anti-enumeration behavior;
- expiry, invalid token, replay, invalidation, password replacement, and all-session
  revocation evidence;
- cold-start and warm-navigation deep-link evidence on authorized physical devices;
- privacy-safe failure evidence and a confirmed disable procedure.

For managed media:

- signed private upload with an approved synthetic fixture;
- normalization, classifier, OCR, moderation, derivative delivery, and immutable URL
  evidence;
- deletion, stale-upload expiry, claim recovery, and cleanup evidence;
- rejected and failed paths without public exposure;
- no raw user content or provider payload in logs or evidence;
- emergency disable and worker-stop rehearsal;
- capability contract remains disabled throughout the smoke run.

The dedicated smoke-script slice will provide the bounded scripts. Until then,
operators must not substitute ad hoc production commands or user content.

### 8. Capability enablement

Obtain a separate approval for each capability. Repeat target confirmation and
confirm the rollback owner and observer are active.

Enable in this order:

1. password-reset delivery;
2. managed-media uploads.

The order reduces blast radius by activating the independent, request-scoped email
path before the multi-stage media path. The capabilities remain independently
reversible and must not be enabled in one combined configuration change.

After each change, stop and observe before enabling the next capability. Abort and
start rollback on degraded readiness, unexpected capability state, provider quota
or authentication failure, worker backlog growth, privacy leakage, security concern,
or unexplained error-rate increase.

### 9. Post-enablement verification

For the selected capability, verify:

- the capability contract is enabled and ready;
- health remains green;
- aggregate latency, failure, provider, queue, and worker metrics remain within
  approved bounds;
- privacy-safe logs contain no forbidden fields;
- existing product paths remain healthy;
- the rollback owner remains available through the approved rollback window.

A successful staging rehearsal records the exact sequence, timing, evidence,
exceptions, and rollback result. Production must not proceed from an incomplete or
materially different rehearsal.

## Production execution order

Production repeats the staging sequence; it does not copy staging values.

1. Confirm target `production`, exact SHAs, release ID, roles, and approved window.
2. Re-run the complete preflight against production-specific secrets,
   infrastructure, domains, associations, quotas, and policies.
3. Approve the exact production migration plan, backup, restore owner, schema
   compatibility, and forward-fix path.
4. Execute migrations through authorized production tooling.
5. Deploy the exact green backend SHA with both product flags false.
6. Verify health and configured/ready/disabled capability state.
7. Run worker readiness with schedules disabled.
8. Start workers in the documented recovery-first order after separate approval.
9. Run the approved bounded production verification that does not create public user
   content or expose secrets.
10. Enable password-reset delivery only after its production gates pass.
11. Observe through the approved window.
12. Enable managed-media uploads only after its independent production gates pass.
13. Observe through the approved window and close the change only after evidence is
    accepted.

A production target confirmation is repeated immediately before steps 4, 5, 8,
10, and 12.

## Rollback triggers

Start rollback when any of the following is observed and cannot be explained and
bounded immediately:

- capability contract reports an inconsistent state;
- health or authentication regression;
- provider authentication or quota failure;
- worker crash loop, unbounded retry, stuck claim, or uncontrolled backlog;
- private object exposure or immutable-delivery policy mismatch;
- sender or reset-link association failure;
- elevated delivery, moderation, processing, deletion, or cleanup failures;
- user-content, token, identifier, signed URL, OCR text, or secret leakage;
- schema incompatibility;
- legal-hold, retention, audit, or deletion boundary violation;
- inability to observe or execute rollback safely.

## Rollback order

Rollback uses the exact target, current backend SHA, current schema version, incident
or rollback ID, and named owner. It is not a generic destructive reset.

### 1. Freeze and assess

- stop further rollout changes;
- preserve current configuration and aggregate evidence;
- identify the affected capability and current exact SHAs;
- confirm the database schema version and last compatible backend SHA;
- keep the rollback owner and observer active.

### 2. Disable product capabilities

First set the affected product exposure to disabled. During a broad incident, set
both to false:

```text
SOCIAL_MEDIA_UPLOADS_ENABLED=false
PASSWORD_RESET_DELIVERY_ENABLED=false
```

Verify the capability contract reports unavailable or disabled and new public
operations fail safely. Do not wait for worker shutdown before removing public
exposure.

### 3. Stop worker scheduling

For managed-media rollback:

1. remove `/etc/smart-fitness/workers.enabled`;
2. stop continuous moderation processing;
3. stop continuous derivative-delivery processing;
4. stop and disable worker timers;
5. allow in-flight work to settle within its bounded stop timeout.

Do not kill database transactions arbitrarily or clear claim tokens to make a queue
look empty.

### 4. Preserve state and evidence

Do not:

- delete private or delivered media as a generic rollback;
- mass-delete database rows;
- clear processing tokens, claim tokens, or state versions;
- remove legal holds;
- purge audit, review, appeal, retention, or cleanup history;
- invalidate all credentials without a confirmed security reason;
- publish provider payloads or user content as evidence.

Record exact SHAs, schema version, capability state, bounded aggregate failure
categories, worker type, operation, duration, and incident reference.

### 5. Roll back backend code only when schema-compatible

Deploy the last compatible exact green backend SHA only after proving it supports
the current schema. Prefer a forward fix when compatibility is uncertain.

Automatic migration rollback and destructive down migration are prohibited. A code
rollback does not authorize data rollback, media deletion, or audit deletion.

### 6. Rotate or revoke credentials only when required

Credential rotation or revocation follows capability disablement, worker shutdown,
and evidence preservation. It requires the security owner when compromise or
provider misuse is suspected.

Do not print old or new values. Do not delete provider data or DNS records as a
routine credential rollback.

### 7. Verify rollback

Confirm:

- backend health;
- capability contract disabled;
- privacy-safe worker readiness manifest;
- schema compatibility;
- pending and held state preserved;
- no accidental worker restart;
- incident owner acceptance and a documented path to forward fix or rehearsed
  re-enable.

Workers and capabilities remain disabled until the cause is understood and the
complete applicable sequence is repeated.

## Partial rollback guidance

### Password-reset provider outage

Disable `PASSWORD_RESET_DELIVERY_ENABLED` first. Preserve generic accepted responses
and token invalidation semantics. Managed media may remain enabled only when the
incident is demonstrably isolated and the observer confirms no shared backend,
secret-store, network, or security impact.

### Managed-media provider or worker outage

Disable `SOCIAL_MEDIA_UPLOADS_ENABLED` first, then stop worker scheduling. Preserve
pending, rejected, appealed, failed, held, and cleanup-eligible records and objects.
Password reset may remain enabled only when the incident is isolated.

### Backend regression without provider failure

Disable affected capabilities, stop affected workers, and roll back code only after
schema compatibility is proven. Do not rotate provider credentials merely because
of an application regression.

### Suspected credential compromise

Disable the affected capability, stop dependent workers, preserve evidence, then
rotate or revoke the affected credential through approved tooling. Review provider
access logs without copying sensitive payloads into repository or incident comments.

## Source completion does not imply operational readiness

This source slice defines order and safeguards only. It does not perform or claim:

- migration execution outside CI;
- backend deployment;
- worker installation, scheduling, or startup;
- provider calls, account setup, quota approval, or credential changes;
- bucket, CDN, sender, DNS, AASA, or Digital Asset Links deployment;
- staging or production smoke success;
- capability enablement;
- OTA/EAS publication, native build, installation, or physical-device validation;
- production release or rollback rehearsal.
