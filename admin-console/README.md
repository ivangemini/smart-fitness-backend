# Peptonio Admin Console

Private web operations console for Smart Fitness / Peptonio.

## Deployment

- production hostname: `admin.peptonio.com`;
- backend authority: `https://api.peptonio.com`;
- hosting: standalone Vercel project with `admin-console` as Root Directory;
- the mobile application remains independent and never bundles this package.

## Security model

The browser talks only to the Next.js BFF. The BFF calls the production backend server-to-server.

- backend access and refresh tokens are stored only in `HttpOnly` cookies;
- production cookies are `Secure` and `SameSite=Strict`;
- tokens are never stored in `localStorage` or exposed through `NEXT_PUBLIC_*` variables;
- login is accepted only after `/v1/admin/session` confirms backend admin authorization;
- every `/v1/admin/*` request repeats ordinary authentication plus the server-side admin gate;
- a 401 triggers one bounded refresh-token rotation through the normal backend flow;
- a 403 clears the web admin session;
- backend admin access remains fail-closed unless explicitly enabled.

Runtime activation remains server-only:

```dotenv
ADMIN_CONSOLE_ENABLED=true
ADMIN_USER_EMAILS=owner@example.com
```

`ADMIN_USER_EMAILS` is the initial exact-email operator allowlist. It is not a substitute for persisted multi-role RBAC.

## Console environment

```dotenv
ADMIN_BACKEND_BASE_URL=https://api.peptonio.com
```

This variable is server-only. Do not rename it to `NEXT_PUBLIC_*`.

## Current read-only surfaces

### Dashboard schema v2

The dashboard shows server-authoritative aggregate counts only:

- total accounts;
- new accounts over 7 and 30 days;
- currently active accounts based on valid non-revoked sessions;
- completed workouts over 7 days;
- food entries over 7 days;
- Coach runs over 7 days;
- Labs documents created over 7 days;
- non-deleted social workout posts over 7 days.

### Account directory schema v2

The Users surface supports bounded server-side search by email or display name and returns only operational metadata:

- account identity/display fields;
- active session count;
- latest active-session creation time;
- completed workout count;
- latest completed workout time.

Password hashes, refresh-token hashes, raw Labs documents, provider credentials, private provider payloads and hidden model reasoning are never included in admin DTOs.

## Mutation boundary

The console remains read-only. User suspension/deletion, feature-flag writes, moderation, Knowledge editorial publication, Labs operations, notifications and subscription actions require separately reviewed permissions and durable audit semantics before they may be exposed remotely.

In particular, do not add a database-backed admin audit table or persisted feature-flag authority opportunistically while another migration-owning workstream is active. Those capabilities need an explicit migration/ownership package.

## Validation

From `admin-console/`:

```bash
npm install
npm run typecheck
npm run build
```

The permanent Backend CI also runs the console typecheck and production Next.js build.
