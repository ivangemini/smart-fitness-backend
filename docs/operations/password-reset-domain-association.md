# Password Reset Sender and Link Domain Association

## Status and authorization boundary

This runbook defines source-prepared requirements for the Resend sender domain and the HTTPS domain used by Smart Fitness password-reset links. It does not authorize buying a domain, adding a domain to Resend, changing DNS, creating credentials, deploying association files, registering callbacks, sending real email, deploying the backend, enabling password reset, publishing an OTA update, creating a native build, or testing on a physical device.

The source templates are:

- `deploy/associations/password-reset-sender-domain.template.json`;
- `deploy/associations/apple-app-site-association.template.json`;
- `deploy/associations/assetlinks.template.json`.

They contain placeholders and are not deployment-ready until an authorized operator supplies environment-specific ownership and signing inputs.

## Cross-repository contract

The same exact reset route must be configured in both repositories:

```text
https://<owned-link-host>/auth/reset-password
```

Backend runtime variable:

```text
PASSWORD_RESET_APP_LINK_BASE_URL
```

Mobile build variable:

```text
PASSWORD_RESET_APP_LINK_BASE_URL
```

The host and path must match exactly. The mobile source rejects non-HTTPS URLs, credentials, ports, query strings, fragments, IP literals, and routes other than `/auth/reset-password`. The backend appends the one-time token only while constructing the delivery link. Tokens remain application-owned inputs and must not appear in association files, DNS records, logs, analytics, diagnostics, or infrastructure names.

Current mobile identifiers, verified from source, are:

```text
iOS bundle identifier: com.dzahard28.smartfitnessapp
Android package name: com.dzahard28.smartfitnessapp
```

The Apple Team ID and Android release signing SHA-256 fingerprint are external signing inputs and remain placeholders.

## Environment separation

Every rendered sender or association artifact must explicitly target either `staging` or `production`.

Use independently reviewed values for:

- sender subdomain;
- link host;
- Resend domain object and API key;
- Apple Team ID and associated-domain entitlement;
- Android release or Play App Signing certificate fingerprint;
- association-file hosting and cache policy;
- backend and mobile build environment values.

Do not infer the target from credentials, shell state, branch names, current DNS, or a provider dashboard session. Do not publish staging app identifiers or signing fingerprints on the production link host, or production values on a staging host.

## Resend sender-domain DNS

Resend requires an owned domain and recommends a sending subdomain to isolate sending reputation. The provider dashboard is the source of truth for every generated record name, value, and priority.

The sender-domain template records the required classes without embedding real values:

- DKIM `TXT` record;
- SPF `TXT` record for the provider-generated return-path host;
- `MX` record used for bounce and complaint feedback;
- optional DMARC `TXT` record only after a separate security and deliverability policy review.

Required controls:

- copy provider-generated values exactly rather than reconstructing them;
- keep the configured `PASSWORD_RESET_FROM_ADDRESS` inside the verified sending domain;
- keep API keys in the approved secret store, never DNS or repository files;
- leave open and click tracking disabled for password-reset messages;
- review enforced-TLS behavior before enabling it because failed TLS negotiation can prevent delivery;
- do not reuse one environment's provider-generated records or credentials in another environment;
- require provider status `verified` before capability enablement;
- document rollback before any DNS mutation.

DNS propagation or provider verification does not enable password reset. The product flag remains a separate explicit gate.

## Sender-domain inspection

The following are non-mutating examples only. Replace every placeholder and name the target environment before use:

```bash
dig TXT __RESEND_GENERATED_DKIM_HOST__
dig TXT __RESEND_GENERATED_RETURN_PATH_HOST__
dig MX __RESEND_GENERATED_RETURN_PATH_HOST__
```

Compare public DNS with the exact values shown for the environment-specific Resend domain. Do not paste API keys, full provider responses, or unrelated DNS-zone contents into evidence.

## Apple universal-link association

Publish the rendered Apple file at exactly:

```text
https://<owned-link-host>/.well-known/apple-app-site-association
```

Required hosting controls:

- HTTPS with a valid certificate;
- no redirect;
- JSON response with an appropriate JSON content type;
- public unauthenticated read access to this static file only;
- no cookies, tokens, user-specific content, or environment secrets;
- independently hosted file for each associated host or subdomain.

The rendered `appIDs` value is:

```text
<Apple Team ID>.com.dzahard28.smartfitnessapp
```

The mobile build must contain the matching associated-domain entitlement:

```text
applinks:<owned-link-host>
```

The template associates only `/auth/reset-password`. Do not add wildcard routes. The application still validates the complete URL and exact one-time token after launch; association does not authorize an account action by itself.

Apple-associated-domain caching can delay propagation. Do not treat a successful origin fetch as physical-device evidence, and do not claim runtime completion without a newly built app containing the entitlement.

## Android App Links association

Publish the rendered Android file at exactly:

```text
https://<owned-link-host>/.well-known/assetlinks.json
```

Required hosting controls:

- HTTPS;
- no redirect;
- `Content-Type: application/json`;
- public unauthenticated read access to the static file only;
- one file on every host named by the Android intent filters.

The target package is:

```text
com.dzahard28.smartfitnessapp
```

Use the SHA-256 fingerprint of the certificate that signs the installed release. When Play App Signing is used, the Play signing certificate is the device-facing source of truth and may differ from a local upload certificate.

The template includes an exact `/auth/reset-password` dynamic rule followed by an exclusion for other paths. Android 15 and later can use these server-side rules. Earlier Android versions rely on the statically built verified intent filter and the application's strict route parser. The dynamic rule must not broaden the scope declared in the app manifest.

Do not add debug, preview, upload-key, or unrelated application fingerprints to the production file without an explicit environment and signing review.

## Association-file inspection

These examples only read public files:

```bash
curl -fsS --proto '=https' \
  https://__OWNED_LINK_HOST__/.well-known/apple-app-site-association
curl -fsS --proto '=https' \
  https://__OWNED_LINK_HOST__/.well-known/assetlinks.json
```

Validation evidence must record the target environment, exact host, HTTP status, content type, redirect absence, and a hash of the reviewed static file. Do not record reset URLs or tokens.

Origin inspection is not a substitute for Apple CDN propagation, Android system verification, a native build, or physical-device cold-start and warm-navigation tests.

## Reset-route hosting

The link host must also handle the exact browser route:

```text
/auth/reset-password
```

When the app is not installed or a universal/app link does not open, the browser response must be controlled and privacy-safe. It must not:

- log or render the token through analytics, third-party scripts, referrer-bearing resources, or error reports;
- redirect the token to another host;
- expose account existence;
- perform password replacement without the existing backend reset contract;
- claim success before the backend confirms the reset.

A browser fallback implementation is a separate product and deployment decision. Association-file source preparation does not create it.

## Provider callbacks

The current password-reset integration is send-only. It calls the fixed Resend send endpoint and does not require a webhook or callback route to construct, send, or consume a reset link.

This source boundary therefore requires:

- no callback URL in the templates;
- no public callback route;
- no webhook secret;
- no provider-event payload persistence;
- no domain-status callback as a readiness substitute.

A future webhook requires a separate authenticated and replay-safe contract, strict event allowlisting, signature verification, privacy-safe storage and logging, retention rules, tests, deployment review, and explicit authorization. Provider dashboard registration alone must never enable a callback path.

## Rollback boundary

Before any authorized mutation, record how to reverse it without deleting user data:

- disable the password-reset capability first;
- retain the previous association files until the replacement build and host are validated;
- remove only the environment-specific sender and link-domain records approved for rollback;
- revoke environment-specific provider credentials separately;
- preserve audit evidence without tokens, email addresses, or full DNS-zone exports;
- do not delete the domain or sender identity while an incident review is active.

DNS rollback, provider-domain removal, association-file deployment, and native release rollback remain external operations.

## Source validation

Repository validation is deterministic and network-free:

```bash
npm run lint
npm run format:check
npm run build
npx vitest run src/config/password-reset-domain-association-templates.test.ts
```

The tests parse all templates, enforce exact route and application identifiers, reject wildcard association paths, require placeholder signing inputs, require sender-record classes, preserve disabled tracking and callbacks, and reject credential-shaped or account-specific values.

## External completion gate

Operational completion requires direct authorization plus:

1. owned staging and production sender/link domains;
2. exact provider-generated DNS records and verified Resend status;
3. approved secret-store configuration and sender addresses;
4. rendered and deployed AASA and `assetlinks.json` files;
5. matching backend and mobile build variables;
6. matching Apple entitlement, Team ID, bundle ID, Android package, and release signing fingerprint;
7. backend deployment and migration execution in an explicit non-production target;
8. a new native build;
9. real non-production delivery and reset evidence;
10. physical-device cold-start, warm-navigation, expiry, replay, invalidation, and reauthentication validation;
11. explicit capability enablement only after all gates pass.

Source completion does not imply that a domain, DNS record, sender, association file, provider callback, credential, deployment, native build, or operational password-reset capability exists.

## Official references

- Resend domain management: `https://resend.com/docs/dashboard/domains/introduction`
- Apple associated domains: `https://developer.apple.com/documentation/xcode/supporting-associated-domains`
- Apple universal links: `https://developer.apple.com/documentation/xcode/supporting-universal-links-in-your-app`
- Android website associations: `https://developer.android.com/training/app-links/configure-assetlinks`
