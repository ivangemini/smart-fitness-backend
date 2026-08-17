import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

const sourcePath = new URL(
  '../src/scripts/staging-stories-evidence.ts',
  import.meta.url,
);

const readSource = () => readFile(sourcePath, 'utf8');

describe('staging Stories evidence source boundary', () => {
  it('is pinned to isolated loopback staging and bounded requests', async () => {
    const source = await readSource();

    expect(source).toContain(
      "const STAGING_BASE_URL = 'http://127.0.0.1:3100';",
    );
    expect(source).toContain('const REQUEST_TIMEOUT_MS = 10_000;');
    expect(source).toContain('const MAX_RESPONSE_BYTES = 128 * 1024;');
    expect(source).toContain("response.headers.get('content-length')");
    expect(source).toContain('response.body.getReader()');
    expect(source).toContain('totalBytes > MAX_RESPONSE_BYTES');
    expect(source).toContain('await reader.cancel()');
    expect(source).not.toContain('response.text()');
    expect(source).not.toContain('process.env.STAGING_BASE_URL');
    expect(source).not.toContain('process.env.API_BASE_URL');
  });

  it('uses synthetic identities, verifies fail-closed Stories access, and cleans up', async () => {
    const source = await readSource();

    expect(source).toContain('@example.invalid');
    expect(source).toContain("request('/v1/social/stories'");
    expect(source).toContain('unauthenticated.status === 401');
    expect(source).toContain('list.body.items.length === 0');
    expect(source).toContain("request('/v1/auth/account'");
    expect(source).toContain("request('/v1/auth/me'");
    expect(source).toContain('revoked.status === 401');
  });

  it('emits aggregate evidence without fixture identifiers or credentials', async () => {
    const source = await readSource();

    expect(source).toContain("feature: 'stories_runtime'");
    expect(source).toContain("target: 'isolated_loopback_staging'");
    expect(source).toContain('JSON.stringify(evidence)');
    expect(source).not.toMatch(
      /console\.log\([^)]*(email|password|accessToken|username)/,
    );
    expect(source).not.toMatch(
      /process\.stdout\.write\([^)]*(email|password|accessToken|username)/,
    );
  });
});
