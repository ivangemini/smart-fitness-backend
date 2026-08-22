import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  classifyChangedFiles,
  globToRegExp,
  loadProjectGraph,
  matchesPath,
  validateProjectGraph,
} from './agent-toolkit.mjs';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const graph = loadProjectGraph(projectRoot);

describe('backend agent project graph', () => {
  it('is structurally valid', () => {
    expect(validateProjectGraph(graph)).toBe(true);
    expect(graph.nodes.length).toBeGreaterThan(12);
    expect(graph.edges.length).toBeGreaterThan(10);
  });

  it('matches exact and recursive path patterns', () => {
    expect(
      globToRegExp('src/routes/labs/**').test('src/routes/labs/index.ts'),
    ).toBe(true);
    expect(matchesPath('package.json', ['package.json'])).toBe(true);
    expect(
      matchesPath('src/routes/social/index.ts', ['src/routes/labs/**']),
    ).toBe(false);
  });

  it('marks sync changes as cross-repo and PostgreSQL-sensitive', () => {
    const impact = classifyChangedFiles(graph, ['src/routes/sync/index.ts']);
    expect(impact.matchedNodes).toContain('sync');
    expect(impact.flags.apiContract).toBe(true);
    expect(impact.flags.postgresSensitive).toBe(true);
    expect(impact.crossRepo).toContain('mobile-sync-contract');
    expect(impact.authoritativeGates).toContain('Backend PostgreSQL CI');
    expect(impact.relatedNodes.dependencies).toContain('repositories');
  });

  it('marks schema changes as migration/production sensitive', () => {
    const impact = classifyChangedFiles(graph, [
      'src/schema/knowledge/index.ts',
    ]);
    expect(impact.matchedNodes).toContain('schema-db');
    expect(impact.flags.migrationSensitive).toBe(true);
    expect(impact.flags.productionSensitive).toBe(true);
    expect(impact.authoritativeGates).toContain('Backend PostgreSQL CI');
  });

  it('preserves the admin deployment boundary', () => {
    const impact = classifyChangedFiles(graph, ['admin-console/app/page.tsx']);
    expect(impact.matchedNodes).toContain('admin');
    expect(impact.flags.productionSensitive).toBe(true);
    expect(impact.deploymentBoundaries.length).toBeGreaterThan(0);
  });

  it('classifies the admin authority plugin as both composition and admin security surface', () => {
    const impact = classifyChangedFiles(graph, ['src/plugins/admin.ts']);
    expect(impact.matchedNodes).toContain('app-composition');
    expect(impact.matchedNodes).toContain('admin');
    expect(impact.flags.securitySensitive).toBe(true);
    expect(impact.flags.productionSensitive).toBe(true);
    expect(impact.deploymentBoundaries.length).toBeGreaterThan(0);
  });

  it('classifies deleted contract files by path', () => {
    const impact = classifyChangedFiles(graph, ['src/routes/auth/legacy.ts']);
    expect(impact.matchedNodes).toContain('auth');
    expect(impact.crossRepo).toContain('mobile-auth-contract');
  });

  it('reports unknown paths instead of silently under-validating', () => {
    const impact = classifyChangedFiles(graph, [
      'unexpected/new-runtime.surface',
    ]);
    expect(impact.unmatchedFiles).toEqual(['unexpected/new-runtime.surface']);
  });

  it('runs the repository integrity guard inside the ordinary Vitest suite', () => {
    const result = spawnSync(
      process.execPath,
      ['scripts/check-agent-navigation.mjs'],
      {
        cwd: projectRoot,
        encoding: 'utf8',
      },
    );
    expect(result.status, result.stderr || result.stdout).toBe(0);
  });
});
