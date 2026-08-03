# Storage and Delivery Policy Templates

## Status and authorization boundary

This runbook describes source-prepared, provider-neutral policy requirements for private managed-media storage, immutable media delivery, and the CDN origin boundary. It does not authorize provider selection, account creation, infrastructure provisioning, credentials, DNS, policy application, deployment, real uploads, worker startup, public media enablement, or production activation.

The templates are design contracts, not directly applicable cloud-provider policies:

- `deploy/policies/private-media-storage.policy.example.json`;
- `deploy/policies/immutable-media-delivery.policy.example.json`;
- `deploy/policies/media-cdn-origin.policy.example.json`.

An authorized infrastructure owner must translate them into the selected provider's syntax, retain every required control, target one environment explicitly, and submit the resulting policy for security and operational review before application.

## Target separation

Every translated policy must name exactly one target: `staging` or `production`. Never infer the target from the current directory, hostname, active credentials, shell history, or bucket name.

Staging and production require independently reviewed:

- buckets or isolated namespaces;
- backend identities;
- CDN origin identities;
- encryption configuration and keys where applicable;
- exact web origins;
- public base URLs;
- lifecycle and versioning settings;
- monitoring and incident ownership.

Private storage and immutable delivery must remain separate resources or independently enforceable namespaces. A public-delivery identity must not read private quarantine or moderation-master objects.

## Private storage controls

The private template covers the implemented prefixes:

- `private/quarantine/v1/` for presigned inbound uploads;
- `private/moderation/v1/` for backend-created moderation masters.

Required controls:

- block anonymous read, write, list, and policy changes;
- require HTTPS and encryption at rest;
- scope the backend identity to required put, head, get, and delete operations only;
- permit browser upload only through a bounded presigned `PUT`;
- do not expose backend credentials or broad bucket permissions to clients;
- preserve the exact upload-scope and SHA-256 metadata used by the storage adapter;
- keep private objects outside the CDN and every public origin path;
- prevent content, object keys, signed URLs, and credentials from entering logs or evidence.

### Private upload CORS

Native clients do not require CORS. When a web client is not supported for direct upload, remove the CORS rule instead of keeping a broad rule.

When a web client is supported, the translated rule must:

- list exact HTTPS product origins;
- allow `PUT` only;
- allow only `content-type` and `x-amz-meta-smart-fitness-upload-scope` request headers;
- expose only `etag`;
- reject wildcard origins and credentialed cross-origin requests;
- use a bounded preflight cache duration.

CORS is not an authorization boundary. The presigned URL, exact object namespace, required signed headers, expiry, and backend state transition remain authoritative.

## Immutable delivery controls

The delivery template covers only `public/social-media/v1/`. Objects are content-addressed JPEG variants and use the exact cache directive `public, max-age=31536000, immutable`.

Required controls:

- block anonymous origin read, write, and list;
- allow backend put, head, bounded prefix list, and delete only within the managed prefix;
- allow the private CDN origin identity to perform `GET` and `HEAD` only;
- require HTTPS and encryption at rest;
- require SHA-256 metadata and a content hash embedded in the object key;
- preserve no-overwrite semantics corresponding to `If-None-Match: *`;
- reject non-JPEG content and objects larger than the adapter's bounded size;
- keep direct origin public access disabled even though the resulting CDN URL is public;
- prevent object keys, origin credentials, and content from entering logs or evidence.

Public readability must come through the reviewed CDN path, not a public bucket or an anonymous origin policy.

## CDN origin controls

The CDN template is limited to the immutable delivery prefix. It must not route private storage, API traffic, user-controlled origins, or arbitrary bucket paths.

Required controls:

- use one exact HTTPS public base URL;
- connect to a private delivery origin through a dedicated origin identity;
- allow viewer and origin methods `GET` and `HEAD` only;
- do not forward query strings, cookies, authorization headers, or request bodies;
- do not permit directory listing;
- accept only `image/jpeg` responses for managed objects;
- preserve the one-year immutable cache directive without dynamic image mutation;
- disable automatic invalidation on write because object keys are content-addressed;
- require an explicit environment, path, and incident reference for emergency invalidation;
- keep access evidence aggregate and free of object keys, identities, headers, and user data.

A CDN cache is not the source of truth for deletion or legal hold. Domain state, retention deadlines, and legal holds remain authoritative in the database.

## Lifecycle, retention, and legal hold

Do not configure age-based automatic expiration for either managed private prefix or the immutable public prefix. The application owns deletion eligibility through persisted state, retention deadlines, review and appeal state, cleanup operations, and legal holds.

A provider lifecycle rule that deletes managed objects independently could:

- remove evidence before an appeal or incident review completes;
- violate a legal hold;
- leave database state pointing to missing objects;
- bypass idempotent cleanup and append-only audit;
- make rollback and recovery non-deterministic.

Provider-specific cleanup for incomplete multipart uploads or noncurrent versions requires a separate explicit review. The current adapters do not use multipart upload as a product contract, and no generic lifecycle value is approved by these templates.

## Least-privilege identity boundaries

The translated provider policies must preserve these boundaries:

- private backend identity: private managed prefixes only; put, head, get, delete;
- delivery backend identity: immutable delivery prefix only; put, head, bounded prefix list, delete;
- CDN origin identity: immutable delivery prefix only; get and head;
- mobile and web clients: no provider identity and no bucket-level access;
- operators: no standing content-read permission merely to run readiness or inspect aggregate evidence.

Do not combine private storage, delivery, CDN, database, Rekognition, Resend, and deployment permissions into one broad identity.

## Placeholder and secret rules

Every `__REQUIRED_...__` value must be replaced only in an authorized environment-specific policy outside the repository. Repository templates must not contain:

- account IDs, tenant IDs, ARNs, project numbers, or real bucket names;
- access keys, secret keys, session tokens, API keys, or signed URLs;
- real domains, origin endpoints, distribution IDs, or credentials;
- user IDs, asset IDs, object keys beyond canonical static prefixes, or media content.

The final provider-specific policy may contain infrastructure identifiers but must not contain secret values unless the provider strictly requires a secret in policy material and a separate security review approves that mechanism.

## Non-destructive source validation

Repository validation is limited to parsing and conformance tests:

```bash
npm run lint
npm run format:check
npm run build
npx vitest run src/config/provider-policy-templates.test.ts
```

These commands do not contact a provider or apply policy. Do not add `apply`, `deploy`, bucket creation, DNS mutation, CDN invalidation, or upload commands to this source-validation section.

## External application gate

Policy translation or application requires direct authorization and all of the following external inputs:

1. selected provider and account ownership;
2. explicit staging or production target;
3. reviewed resource names and exact prefixes;
4. least-privilege backend and CDN identities;
5. encryption and key-rotation ownership;
6. exact web origins and public media base URL;
7. approved lifecycle, versioning, retention, and legal-hold behavior;
8. rollback and emergency-disable procedures;
9. non-production validation that does not use real user media;
10. a separate decision to enable workers or public managed-media capability.

Source completion does not imply that any bucket, namespace, CDN distribution, policy, credential, domain, worker, or product capability exists or is active.
