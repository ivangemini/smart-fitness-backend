import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const bootstrapPath = path.join(
  process.cwd(),
  'scripts/bootstrap-isolated-staging.sh',
);

describe('isolated staging bootstrap source', () => {
  it(
    'locks the bootstrap to the isolated staging project and external env path',
    async () => {
      const source = await readFile(bootstrapPath, 'utf8');

      expect(source).toContain('PROJECT_NAME="smart-fitness-staging"');
      expect(source).toContain('[[ "$ENV_FILE" == /* ]]');
      expect(source).toContain('.env.production|.env.production.*)');
      expect(source).toContain('ENV_DIR_REAL="$(cd "$ENV_DIR" && pwd -P)"');
      expect(source).toContain(
        '[[ "$ENV_FILE" != "$REPO_ROOT" && "$ENV_FILE" != "$REPO_ROOT/"* ]]',
      );
    },
  );

  it(
    'requires fail-closed Labs and private storage before bootstrap',
    async () => {
      const source = await readFile(bootstrapPath, 'utf8');

      expect(source).toContain("grep -q '^LAB_PROCESSING_ENABLED=false$'");
      expect(source).toContain(
        "grep -q '^LAB_EXTRACTION_PROVIDER=unavailable$'",
      );
      expect(source).toContain(
        "grep -q '^PRIVATE_OBJECT_STORAGE_PROVIDER=unavailable$'",
      );
    },
  );

  it(
    'requires loopback health and the privacy-safe unready Labs manifest',
    async () => {
      const source = await readFile(bootstrapPath, 'utf8');

      expect(source).toContain(
        'HEALTH_URL="http://127.0.0.1:${HOST_PORT}/health"',
      );
      expect(source).toContain('enabled: false');
      expect(source).toContain('storageReady: false');
      expect(source).toContain('extractionReady: false');
      expect(source).toContain('interpretationEnabled: false');
      expect(source).toContain('ready: false');
    },
  );
});
