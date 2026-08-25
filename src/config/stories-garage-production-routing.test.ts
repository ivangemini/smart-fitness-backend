import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { MANAGED_MEDIA_PUBLIC_KEY_PREFIX } from '../modules/media-delivery/contracts.js';

const readRepositoryFile = (path: string): string =>
  readFileSync(join(process.cwd(), path), 'utf8');

describe('Stories Garage production routing', () => {
  it('exposes only the immutable managed-media namespace through Garage web', () => {
    const caddy = readRepositoryFile('deploy/Caddyfile');
    const publicPath = `/${MANAGED_MEDIA_PUBLIC_KEY_PREFIX}*`;

    expect(caddy).toContain(`path ${publicPath}`);
    expect(caddy).toContain('method GET HEAD');
    expect(caddy).toContain('reverse_proxy garage:3902');
    expect(caddy).toContain('reverse_proxy garage:3900');
  });

  it('keeps the Garage website listener internal and hostname-scoped', () => {
    const garage = readRepositoryFile('deploy/garage.toml.example');

    expect(garage).toContain('[s3_web]');
    expect(garage).toContain('bind_addr = "[::]:3902"');
    expect(garage).toContain('root_domain = ".peptonio.com"');
    expect(garage).toContain(
      'The existing private bucket must keep website hosting disabled.',
    );
  });

  it('ships continuous moderation and delivery workers behind an explicit profile', () => {
    const compose = readRepositoryFile('docker-compose.prod.yml');

    expect(compose).toContain('social-media-moderation-worker:');
    expect(compose).toContain('social-media-delivery-worker:');
    expect(compose.match(/- social-media-workers/gu)?.length).toBe(2);
    expect(compose).toContain('- social:media-moderation-worker');
    expect(compose).toContain('- social:media-delivery-worker');
    expect(compose.match(/- continuous/gu)?.length).toBeGreaterThanOrEqual(2);
  });
});
