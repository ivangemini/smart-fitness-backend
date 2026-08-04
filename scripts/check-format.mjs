import { execFileSync } from 'node:child_process';
import process from 'node:process';

const formatted = execFileSync(
  'npx',
  ['prettier', 'tests/staging-managed-media-worker-order-composition.test.ts'],
  { encoding: 'utf8' },
);

process.stdout.write(formatted);
process.exitCode = 1;
