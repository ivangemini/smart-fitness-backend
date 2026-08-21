# Peptonio Admin Console

Private web operations console for Smart Fitness / Peptonio.

## Intended deployment

- public hostname: `admin.peptonio.com`
- backend authority: `https://api.peptonio.com`
- recommended hosting: a Docker Compose service on the VPS behind Caddy
- mobile application remains independent; this package is never bundled into Expo

A source merge does not create DNS records, deploy this console, or enable backend admin access.

## Security model

The browser talks only to this Next.js application. Next route handlers act as a BFF and call the production backend server-to-server.

- backend access and refresh tokens are stored only in `HttpOnly` cookies;
- production cookies are `Secure` and `SameSite=Strict`;
- tokens are not stored in `localStorage` or exposed through `NEXT_PUBLIC_*` variables;
- login is accepted only after `/v1/admin/session` confirms backend admin authorization;
- backend `/v1/admin/*` routes repeat normal authentication plus the admin authorization gate;
- a 401 triggers one refresh-token rotation through the existing backend refresh flow;
- a 403 clears the web admin session;
- admin backend access is disabled by default.

The first console slice is intentionally read-only.

## Backend runtime prerequisites

Before a deliberate environment activation, configure backend secrets outside the repository:

```dotenv
ADMIN_CONSOLE_ENABLED=true
ADMIN_USER_EMAILS=owner@example.com
```

`ADMIN_USER_EMAILS` is a comma-separated allowlist of existing Smart Fitness accounts. It is an initial fail-closed operator gate, not the final multi-role RBAC model.

Keep the default in unapproved environments:

```dotenv
ADMIN_CONSOLE_ENABLED=false
ADMIN_USER_EMAILS=
```

## Console environment

Server-only variable:

```dotenv
ADMIN_BACKEND_BASE_URL=https://api.peptonio.com
```

Do not rename it to `NEXT_PUBLIC_*`.

## Local validation

From this directory:

```bash
npm install
npm run typecheck
npm run build
```

## Production container

Use the `admin-console/Dockerfile` with the root production Compose stack. The container listens on port `3000` internally and is only reachable through Caddy on `admin.peptonio.com`.

## Current v1 surfaces

- authenticated admin session verification;
- read-only dashboard metrics;
- paginated read-only account directory;
- server-side access-token refresh;
- logout/session cleanup.

Planned later surfaces require their own permission and audit contracts before mutation is enabled, including moderation actions, feature flags, content/editorial operations, Labs operations, notifications and subscription tooling.
