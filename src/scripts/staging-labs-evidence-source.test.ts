import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const evidenceRunnerPath = path.join(
  process.cwd(),
  'scripts/run-staging-labs-evidence.sh',
);

describe('staging Labs evidence runner source', () => {
  it('stays isolated from production configuration', async () => {
    const source = await readFile(evidenceRunnerPath, 'utf8');

    expect(source).toContain('PROJECT_NAME="smart-fitness-staging"');
    expect(source).toContain('deploy/docker-compose.staging.yml');
    expect(source).toContain('staging env must live outside the repository');
    expect(source).toContain('.env.production|.env.production.*');
    expect(source).toContain('staging env must have mode 0600');
    expect(source).not.toContain('docker compose down');
    expect(source).not.toContain('.env.production ');
  });

  it('fails closed before exactly one worker invocation', async () => {
    const source = await readFile(evidenceRunnerPath, 'utf8');

    expect(source).toContain("grep -q '^LAB_PROCESSING_ENABLED=true$'");
    expect(source).toContain("grep -q '^LAB_EXTRACTION_PROVIDER=gemini$'");
    expect(source).toContain(
      "grep -q '^PRIVATE_OBJECT_STORAGE_PROVIDER=s3_compatible$'",
    );
    expect(source).toContain('interpretationEnabled: false');
    expect(source).toContain('ready: true');

    const workerMatches = source.match(/lab-processing-worker\.js/g) ?? [];
    expect(workerMatches).toHaveLength(1);
  });

  it('never prints configured secret values', async () => {
    const source = await readFile(evidenceRunnerPath, 'utf8');

    expect(source).toContain('LAB_GEMINI_API_KEY');
    expect(source).toContain('PRIVATE_OBJECT_STORAGE_SECRET_ACCESS_KEY');
    expect(source).not.toContain('cat "$ENV_FILE"');
    expect(source).not.toContain('set -x');
  });
});
