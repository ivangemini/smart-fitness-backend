# Storage and Immutable Delivery Policy Templates

## Status

The repository contains provider-neutral policy contracts for the storage and
CDN boundaries already implemented by the backend adapters:

- `ops/policies/storage/private-quarantine-policy.template.json`;
- `ops/policies/storage/immutable-delivery-policy.template.json`;
- `ops/policies/storage/cdn-origin-policy.template.json`.

These files are reviewable security requirements, not directly deployable AWS,
Cloudflare, Backblaze, MinIO, or other provider configuration. A later approved
infrastructure change must translate them into the selected provider's native
policy language without weakening any invariant.

No account, bucket, namespace, CDN distribution, identity, domain, credential,
DNS record, policy attachment, provider call, deployment, environment
activation, or product enablement is created by these templates.

## Required rendering boundary

Every rendered policy must replace all placeholders and explicitly name either
`staging` or `production`. The source templates intentionally contain only
placeholders such as:

- `__TARGET_ENVIRONMENT__`;
- `__PRIVATE_BUCKET_OR_NAMESPACE__`;
- `__DELIVERY_BUCKET_OR_NAMESPACE__`;
- `__BACKEND_SERVICE_IDENTITY__`;
- `__CDN_ORIGIN_IDENTITY__`;
- `__PUBLIC_MEDIA_DOMAIN__`.

Staging and production require independently reviewed resources and identities.
Do not infer an environment from credentials, hostnames, shell state, or the
current directory. Do not reuse a production identity in staging.

## Private quarantine boundary

The private template covers exactly two application-owned namespaces:

```text
private/quarantine/v1/
private/moderation/v1/
```

The storage resource must remain private at both bucket and object level:

- every public-access-block control is enabled;
- anonymous reads and writes are denied;
- object ACLs are disabled;
- transport requires TLS;
- encryption at rest is required;
- the backend identity has only object `PUT`, `HEAD`, bounded `GET`, and
  idempotent `DELETE` access inside the two prefixes;
- bucket-wide listing is not granted;
- access to unrelated resources is denied.

The adapter's signed client upload contract is restricted to `PUT` under
`private/quarantine/v1/`. The signature includes:

- `content-length`;
- `content-type`;
- `x-amz-meta-smart-fitness-upload-scope` with the exact value
  `private-quarantine-v1`.

A provider translation must not allow callers to add unsigned arbitrary headers,
change the target prefix, list objects, read uploaded content publicly, or use a
signed URL after its bounded expiry.

Native mobile clients do not require browser CORS. The template therefore keeps
CORS disabled. A later web upload surface may enable it only for exact reviewed
HTTPS origins, only `PUT` and `HEAD`, and only the required signed headers. A
wildcard origin and credentialed cross-origin requests remain prohibited.

Backend-created private objects use immutable create semantics:

```text
If-None-Match: *
x-amz-meta-smart-fitness-sha256: <sha256>
```

The translated policy must preserve conditional creation and must not introduce
an overwrite permission.

## Immutable public-delivery boundary

The delivery resource is separate from private quarantine storage and owns only:

```text
public/social-media/v1/
```

Backend delivery writes are limited to object `PUT`, `HEAD`, and `DELETE`, plus
prefix-constrained `ListObjectsV2` for bounded cleanup. The backend identity does
not need public-object `GET`; the CDN origin identity receives read-only `GET`
and `HEAD` access to the exact public prefix.

Direct anonymous origin access remains blocked. Public delivery is mediated by
the reviewed CDN origin identity. Bucket ACLs are disabled, all public-access
block controls remain enabled, TLS and encryption at rest are required, and
neither identity may access unrelated resources.

Every immutable object must satisfy the existing adapter contract:

- object key under `public/social-media/v1/`;
- content-hash-derived `.jpg` name;
- `Content-Type: image/jpeg`;
- maximum size 16 MiB;
- `Cache-Control: public, max-age=31536000, immutable`;
- `x-amz-meta-smart-fitness-sha256` matching the bytes and object key;
- conditional creation with `If-None-Match: *`;
- no overwrite path.

Application cleanup owns deletion. The storage lifecycle must not silently expire
active objects, bypass legal holds, or delete content merely because a provider
reports it as old or noncurrent. Orphan cleanup requires application-owned
state/evidence. Provider-specific versioning may be enabled later, but automatic
noncurrent-version expiry is not approved by this template.

## CDN origin boundary

The CDN template permits viewer `GET` and `HEAD` only. It requires HTTPS, a
reviewed minimum TLS version, an authenticated origin identity, and the exact
immutable namespace. Viewer request bodies, origin writes, list operations,
deletes, and direct origin bypass are denied.

The cache key excludes query strings and cookies because immutable object keys
contain their content identity. Authorization and arbitrary viewer headers are
not forwarded. The origin's exact one-year immutable cache control is preserved,
so routine invalidation is unnecessary. Emergency invalidation remains an
explicit approved operation.

The CDN must not log query strings, cookies, authorization data, raw object keys,
or request bodies. Aggregate access metrics may be retained for an approved
bounded period. Security headers must block content-type sniffing and preserve
the reviewed cross-origin resource policy.

## CORS and public-read distinction

CORS is a browser response policy; it does not make a private bucket private and
it does not replace origin authorization. The required order is:

1. block anonymous origin access;
2. grant least-privilege backend and CDN identities;
3. require TLS and encryption;
4. restrict namespaces and methods;
5. add exact CORS origins only when a browser surface exists.

The private resource never permits public reads. The delivery resource permits
public viewing only through the CDN, not by weakening the bucket policy.

## Lifecycle and retention

The application already owns media state, retention deadlines, cleanup,
appeals, legal holds, and deletion retries. Storage lifecycle configuration must
remain subordinate to that state machine.

Allowed source-prepared lifecycle behavior is limited to aborting incomplete
multipart uploads after a short bounded period. Automatic object expiry and
noncurrent-version expiry remain disabled until a later policy explicitly proves
compatibility with:

- pending moderation;
- approved delivery;
- appeals and review evidence;
- retention deadlines;
- legal holds;
- retryable cleanup and idempotent deletion.

## Least-privilege identities

At minimum, separate the following identities:

- backend private-storage identity;
- backend immutable-delivery identity, which may be the same backend workload
  only if its permissions remain resource-scoped;
- CDN read-only origin identity;
- human or CI infrastructure administrator, outside application runtime.

No application identity receives policy-management, bucket-management,
credential-management, cross-account administration, or unrestricted wildcard
permissions.

## Translation review checklist

Before attaching a provider-specific policy, verify:

1. all placeholders are replaced without committing secrets;
2. the target is explicitly staging or production;
3. private and delivery resources or namespaces are separate;
4. all public-access-block and ACL-disabling controls are preserved;
5. every action is scoped to the exact identity, resource, and prefix;
6. conditional no-overwrite behavior is preserved;
7. required metadata and cache-control values are enforceable;
8. direct origin access is blocked and CDN access is read-only;
9. CORS has no wildcard origins or credentials;
10. lifecycle rules cannot bypass application retention or legal holds;
11. logs exclude content, signed URLs, credentials, public URLs, and object keys;
12. rollback removes newly attached policy without deleting stored objects.

Any provider limitation that prevents an invariant from being represented blocks
that provider translation and must not be silently documented as equivalent.

## Deterministic validation

Repository tests parse all three JSON templates and assert:

- exact schema and template kinds;
- explicit environment and resource placeholders;
- exact private and public namespaces;
- complete public-access blocking;
- TLS and encryption requirements;
- least-privilege action sets;
- disabled wildcard CORS;
- exact signed-upload metadata;
- exact immutable JPEG, hash, conditional-create, and cache-control contract;
- CDN `GET`/`HEAD` only behavior and origin-bypass rejection;
- application-owned, legal-hold-aware deletion;
- absence of credential-shaped or account-specific values;
- documentation coverage for every template.

Provider-specific syntax, actual infrastructure creation, policy application,
real uploads, CDN reads, retention execution, and deletion evidence remain later
explicitly authorized operations.
