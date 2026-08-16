import console from 'node:console';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';

const source = readFileSync(
  resolve(process.cwd(), 'deploy/docker-compose.staging.yml'),
  'utf8',
);

const required = [
  "'127.0.0.1:${STAGING_HOST_PORT:-3100}:3000'",
  'staging_postgres_data:/var/lib/postgresql/data',
  'LAB_PROCESSING_ENABLED: ${LAB_PROCESSING_ENABLED:-false}',
  "PUSH_DELIVERY_ENABLED: 'false'",
  "PUSH_APNS_ENABLED: 'false'",
  "PUSH_FCM_ENABLED: 'false'",
  "SOCIAL_MEDIA_UPLOADS_ENABLED: 'false'",
  'staging_internal:',
  'internal: true',
  'staging_egress:',
];

for (const value of required) {
  if (!source.includes(value)) {
    throw new Error(`Staging compose invariant missing: ${value}`);
  }
}

const forbidden = [
  'container_name:',
  "- '80:80'",
  "- '443:443'",
  'caddy:',
  '.env.production',
  '\n      - postgres_data:/var/lib/postgresql/data',
];

for (const value of forbidden) {
  if (source.includes(value)) {
    throw new Error(`Staging compose isolation violation: ${value.trim()}`);
  }
}

const postgresSection = source.split('\n  backend:')[0] ?? '';
if (postgresSection.includes('staging_egress')) {
  throw new Error('Staging PostgreSQL must not join the egress network');
}

console.log(
  'Staging compose isolation OK: loopback-only ingress, dedicated database volume, private PostgreSQL network, bounded provider egress, fail-closed providers.',
);
