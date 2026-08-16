import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const bootstrapPath = path.join(
  process.cwd(),
  'scripts/bootstrap-isolated-staging.sh',
);

const projectLock = 'PROJECT_NAME="smart-fitness-staging"';
const absoluteEnvLock = '[[ "$ENV_FILE" == /* ]]';
const envRealPath = 'ENV_DIR_REAL="$(cd "$ENV_DIR" && pwd -P)"';
const repoEnvLock = '[[ "$ENV_FILE" != "$REPO_ROOT"';
const labsDisabled = "grep -q '^LAB_PROCESSING_ENABLED=false$'";
const extractionDisabled = "grep -q '^LAB_EXTRACTION_PROVIDER=unavailable$'";
const storageDisabled = "^PRIVATE_OBJECT_STORAGE_PROVIDER=unavailable$";
const healthPrefix = 'HEALTH_URL="http://127.0.0.1:';

describe('isolated staging bootstrap source', () => {
  it('locks staging identity and env location', async () => {
    const source = await readFile(bootstrapPath, 'utf8');

    expect(source).toContain(projectLock);
    expect(source).toContain(absoluteEnvLock);
    expect(source).toContain('.env.production|.env.production.*)');
    expect(source).toContain(envRealPath);
    expect(source).toContain(repoEnvLock);
  });

  it('requires fail-closed Labs providers', async () => {
    const source = await readFile(bootstrapPath, 'utf8');

    expect(source).toContain(labsDisabled);
    expect(source).toContain(extractionDisabled);
    expect(source).toContain(storageDisabled);
  });

  it('requires health and unready Labs state', async () => {
    const source = await readFile(bootstrapPath, 'utf8');

    expect(source).toContain(healthPrefix);
    expect(source).toContain('enabled: false');
    expect(source).toContain('storageReady: false');
    expect(source).toContain('extractionReady: false');
    expect(source).toContain('interpretationEnabled: false');
    expect(source).toContain('ready: false');
  });
});
