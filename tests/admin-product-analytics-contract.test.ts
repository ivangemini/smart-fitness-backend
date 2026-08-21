import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const repositoryRoot = resolve(process.cwd());

describe('admin product analytics contract', () => {
  it('includes Knowledge read evidence without exposing learning payloads', async () => {
    const source = await readFile(
      resolve(
        repositoryRoot,
        'src',
        'repositories',
        'admin-product-analytics.ts',
      ),
      'utf8',
    );

    expect(source).toContain('knowledgeLearningStates');
    expect(source).toContain('knowledge: AdminProductDomainAnalytics');
    expect(source).toContain(
      'gte(knowledgeLearningStates.readAt, sevenDaysAgo)',
    );
    expect(source).toContain(
      'gte(knowledgeLearningStates.readAt, thirtyDaysAgo)',
    );
    expect(source).toContain('countDistinct(knowledgeLearningStates.userId)');
    expect(source).not.toContain('understoodQuizItemIds');
  });

  it('keeps the product response on the v2 aggregate contract', async () => {
    const source = await readFile(
      resolve(repositoryRoot, 'src', 'services', 'admin', 'admin-service.ts'),
      'utf8',
    );

    expect(source).toMatch(
      /AdminProductAnalyticsResponse[\s\S]*schemaVersion:\s*2/u,
    );
    expect(source).toMatch(/getProductAnalytics[\s\S]*schemaVersion:\s*2/u);
  });
});
