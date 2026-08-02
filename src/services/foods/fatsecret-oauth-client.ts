import { AppError } from '../../lib/errors.js';

export type FatSecretOAuthClientConfig = {
  clientId: string;
  clientSecret: string;
  scope: string;
  tokenUrl: string;
};

export type FatSecretOAuthClientOptions = {
  fetchImpl?: typeof fetch;
  now?: () => number;
};

type TokenCache = {
  accessToken: string;
  expiresAtMs: number;
};

const TOKEN_EXPIRY_BUFFER_MS = 60_000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const normalizeScope = (scope: string | string[]): string => {
  const scopes = Array.isArray(scope) ? scope : scope.split(/\s+/);
  return Array.from(
    new Set(scopes.map((entry) => entry.trim()).filter(Boolean)),
  ).join(' ');
};

export class FatSecretOAuthClient {
  private readonly tokenCache = new Map<string, TokenCache>();
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;

  constructor(
    private readonly config: FatSecretOAuthClientConfig,
    options: FatSecretOAuthClientOptions = {},
  ) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.now = options.now ?? Date.now;
  }

  async getAccessToken(scopeOverride?: string | string[]): Promise<string> {
    const scope = normalizeScope(scopeOverride ?? this.config.scope);
    const cachedToken = this.tokenCache.get(scope);
    if (
      cachedToken &&
      cachedToken.expiresAtMs > this.now() + TOKEN_EXPIRY_BUFFER_MS
    ) {
      return cachedToken.accessToken;
    }

    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      scope,
    });
    const basicCredentials = Buffer.from(
      `${this.config.clientId}:${this.config.clientSecret}`,
    ).toString('base64');

    let response: Response;
    try {
      response = await this.fetchImpl(this.config.tokenUrl, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicCredentials}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body,
      });
    } catch (error) {
      throw new AppError(
        502,
        'FATSECRET_TOKEN_REQUEST_FAILED',
        'Food provider authorization failed',
        {
          cause: error instanceof Error ? error.name : 'unknown',
        },
      );
    }

    if (!response.ok) {
      throw new AppError(
        502,
        'FATSECRET_TOKEN_REQUEST_FAILED',
        'Food provider authorization failed',
        {
          statusCode: response.status,
        },
      );
    }

    const payload = (await response.json().catch(() => null)) as unknown;
    if (
      !isRecord(payload) ||
      typeof payload.access_token !== 'string' ||
      payload.access_token.trim().length === 0
    ) {
      throw new AppError(
        502,
        'FATSECRET_TOKEN_RESPONSE_INVALID',
        'Food provider authorization response was invalid',
      );
    }

    const expiresInSeconds =
      typeof payload.expires_in === 'number' &&
      Number.isFinite(payload.expires_in)
        ? payload.expires_in
        : 3600;
    const cacheEntry = {
      accessToken: payload.access_token,
      expiresAtMs: this.now() + expiresInSeconds * 1000,
    };
    this.tokenCache.set(scope, cacheEntry);

    return cacheEntry.accessToken;
  }
}
