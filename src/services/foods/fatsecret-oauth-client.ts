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

export class FatSecretOAuthClient {
  private tokenCache: TokenCache | null = null;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;

  constructor(
    private readonly config: FatSecretOAuthClientConfig,
    options: FatSecretOAuthClientOptions = {},
  ) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.now = options.now ?? Date.now;
  }

  async getAccessToken(): Promise<string> {
    if (this.tokenCache && this.tokenCache.expiresAtMs > this.now() + TOKEN_EXPIRY_BUFFER_MS) {
      return this.tokenCache.accessToken;
    }

    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      scope: this.config.scope,
    });
    const basicCredentials = Buffer.from(`${this.config.clientId}:${this.config.clientSecret}`).toString('base64');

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
      throw new AppError(502, 'FATSECRET_TOKEN_REQUEST_FAILED', 'Food provider authorization failed', {
        cause: error instanceof Error ? error.name : 'unknown',
      });
    }

    if (!response.ok) {
      throw new AppError(502, 'FATSECRET_TOKEN_REQUEST_FAILED', 'Food provider authorization failed', {
        statusCode: response.status,
      });
    }

    const payload = (await response.json().catch(() => null)) as unknown;
    if (!isRecord(payload) || typeof payload.access_token !== 'string' || payload.access_token.trim().length === 0) {
      throw new AppError(502, 'FATSECRET_TOKEN_RESPONSE_INVALID', 'Food provider authorization response was invalid');
    }

    const expiresInSeconds = typeof payload.expires_in === 'number' && Number.isFinite(payload.expires_in) ? payload.expires_in : 3600;
    this.tokenCache = {
      accessToken: payload.access_token,
      expiresAtMs: this.now() + expiresInSeconds * 1000,
    };

    return this.tokenCache.accessToken;
  }
}
