# Password reset contract

Updated: 2026-07-30

## Status

The source-code foundation is implemented. Real email delivery is intentionally disabled until a mail provider and protected server configuration are explicitly selected and activated.

Do not expose reset tokens through API responses, logs, mobile environment variables, analytics, or crash diagnostics.

## Routes

### `POST /v1/auth/forgot-password`

Request:

```json
{
  "email": "user@example.com"
}
```

Response for both registered and unknown addresses:

```json
{
  "accepted": true
}
```

The route must not disclose whether an account exists, whether a cooldown prevented another token, whether delivery is disabled, or whether the mail provider failed.

When delivery is enabled for an existing account, the service:

1. normalizes the email address;
2. applies the bounded per-account request cooldown;
3. generates an opaque random token;
4. stores only its SHA-256 hash;
5. records creation and expiration timestamps;
6. sends the raw token only to the injected server-side delivery adapter;
7. marks the token consumed when delivery fails.

### `POST /v1/auth/reset-password`

Request:

```json
{
  "token": "opaque-token-from-the-delivery-channel",
  "newPassword": "new-password"
}
```

Successful response:

```json
{
  "success": true,
  "requiresReauthentication": true
}
```

A successful reset is atomic:

- the token must exist, remain unconsumed, and be unexpired;
- the account must still exist and remain active;
- the new password must differ from the current password;
- the password hash and user revision are updated;
- every active session is revoked;
- every outstanding reset token for that account is consumed.

Malformed, unknown, expired, already consumed, and replayed tokens use the same safe error code: `AUTH_PASSWORD_RESET_TOKEN_INVALID`.

## Storage

Migration `0011_password_reset_tokens` creates `password_reset_tokens` with:

- an ownership-scoped `user_id` foreign key using `ON DELETE CASCADE`;
- unique `token_hash` storage;
- `created_at`, `expires_at`, and nullable `consumed_at` timestamps;
- indexes for hash lookup, user request history, and expiration cleanup.

Raw reset tokens are never persisted.

## Delivery adapter

`PasswordResetDelivery` is provider-neutral and server-only:

```ts
export type PasswordResetDelivery = {
  enabled: boolean;
  send(request: {
    email: string;
    token: string;
    expiresAt: Date;
  }): Promise<void>;
};
```

The default adapter is disabled. Enabling a provider requires a separate reviewed change covering:

- protected credentials;
- sender identity and verified domain;
- reset-link origin and universal/deep-link handling;
- rate limiting and abuse monitoring without account enumeration;
- provider failure and retry policy;
- retention and deletion policy;
- staging and production smoke tests.

Do not return the token from a development-only endpoint and do not log it as a temporary substitute for email delivery.

## Validation

Blocking backend coverage verifies:

- initial and repeated migration application;
- schema and index presence;
- identical responses for known and unknown emails;
- request cooldown behavior;
- invalid, expired, and replayed token rejection;
- old-password rejection and new-password login;
- access-token and refresh-token revocation;
- invalidation of an undelivered token;
- compiled production startup and `/health`.

## Deployment boundary

Merging this source code does not activate password reset in production. Before deployment, apply migration `0011_password_reset_tokens`. Before user-facing activation, configure a reviewed delivery adapter and validate the complete reset link on staging and real devices.
