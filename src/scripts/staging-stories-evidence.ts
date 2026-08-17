import { randomBytes } from 'node:crypto';

const STAGING_BASE_URL = 'http://127.0.0.1:3100';
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 128 * 1024;

type JsonRecord = Record<string, unknown>;

type Evidence = {
  schemaVersion: 1;
  feature: 'stories_runtime';
  target: 'isolated_loopback_staging';
  registered: boolean;
  profileReady: boolean;
  authenticatedListReady: boolean;
  freshAccountIsolated: boolean;
  unauthenticatedFailClosed: boolean;
  accountDeleted: boolean;
  deletedSessionRejected: boolean;
  ready: boolean;
};

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const request = async (
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    accessToken?: string;
    body?: JsonRecord;
    captureJson?: boolean;
  } = {},
): Promise<{ status: number; body?: unknown }> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = {};
    if (options.accessToken) {
      headers.authorization = `Bearer ${options.accessToken}`;
    }
    if (options.body) headers['content-type'] = 'application/json';

    const response = await fetch(new URL(path, STAGING_BASE_URL), {
      method: options.method ?? 'GET',
      headers,
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      redirect: 'error',
      signal: controller.signal,
    });

    if (!options.captureJson) return { status: response.status };

    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) {
      throw new Error('response exceeds evidence bound');
    }
    return { status: response.status, body: JSON.parse(text) as unknown };
  } finally {
    clearTimeout(timeout);
  }
};

const main = async (): Promise<void> => {
  const suffix = randomBytes(8).toString('hex');
  const fixtureNamespace = `p14stories${suffix}`;
  const email = `${fixtureNamespace}@example.invalid`;
  const password = `Sf-${randomBytes(24).toString('base64url')}!9a`;
  const username = `sf_${suffix}`;

  const evidence: Evidence = {
    schemaVersion: 1,
    feature: 'stories_runtime',
    target: 'isolated_loopback_staging',
    registered: false,
    profileReady: false,
    authenticatedListReady: false,
    freshAccountIsolated: false,
    unauthenticatedFailClosed: false,
    accountDeleted: false,
    deletedSessionRejected: false,
    ready: false,
  };

  let accessToken: string | null = null;

  try {
    const register = await request('/v1/auth/register', {
      method: 'POST',
      body: {
        email,
        password,
        deviceName: `${fixtureNamespace}-device`,
        platform: 'staging-evidence',
        appVersion: 'phase14-stories',
      },
      captureJson: true,
    });
    if (register.status !== 200 || !isRecord(register.body)) {
      throw new Error('synthetic registration failed');
    }
    accessToken =
      typeof register.body.accessToken === 'string'
        ? register.body.accessToken
        : null;
    if (!accessToken) {
      throw new Error('synthetic registration response invalid');
    }
    evidence.registered = true;

    const profile = await request('/v1/social/profile', {
      method: 'PUT',
      accessToken,
      body: { username, displayName: 'Phase 14 Stories Evidence' },
    });
    if (profile.status !== 200) {
      throw new Error('synthetic social profile failed');
    }
    evidence.profileReady = true;

    const list = await request('/v1/social/stories', {
      accessToken,
      captureJson: true,
    });
    if (
      list.status !== 200 ||
      !isRecord(list.body) ||
      !Array.isArray(list.body.items)
    ) {
      throw new Error('Stories list runtime contract failed');
    }
    evidence.authenticatedListReady = true;
    evidence.freshAccountIsolated = list.body.items.length === 0;
    if (!evidence.freshAccountIsolated) {
      throw new Error('fresh synthetic account observed unexpected Stories');
    }

    const unauthenticated = await request('/v1/social/stories');
    evidence.unauthenticatedFailClosed = unauthenticated.status === 401;
    if (!evidence.unauthenticatedFailClosed) {
      throw new Error('Stories route did not fail closed without auth');
    }

    const deleted = await request('/v1/auth/account', {
      method: 'DELETE',
      accessToken,
      body: { password },
      captureJson: true,
    });
    evidence.accountDeleted =
      deleted.status === 200 &&
      isRecord(deleted.body) &&
      deleted.body.success === true;
    if (!evidence.accountDeleted) {
      throw new Error('synthetic account cleanup failed');
    }

    const revoked = await request('/v1/auth/me', { accessToken });
    evidence.deletedSessionRejected = revoked.status === 401;
    if (!evidence.deletedSessionRejected) {
      throw new Error('deleted synthetic session remained usable');
    }

    evidence.ready = true;
  } finally {
    if (accessToken && !evidence.accountDeleted) {
      try {
        const deleted = await request('/v1/auth/account', {
          method: 'DELETE',
          accessToken,
          body: { password },
          captureJson: true,
        });
        evidence.accountDeleted =
          deleted.status === 200 &&
          isRecord(deleted.body) &&
          deleted.body.success === true;
      } catch {
        // The bounded evidence result below remains failed; never print fixture data.
      }
    }

    process.stdout.write(`${JSON.stringify(evidence)}\n`);
  }
};

await main();
