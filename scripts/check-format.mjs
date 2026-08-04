import { execFileSync } from 'node:child_process';
import process from 'node:process';

const files = [
  'src/db/migrations/meta/_journal.json',
  'src/repositories/sync-repository.ts',
  'src/services/sync/sync-conflict-resolution-service.test.ts',
  'src/services/sync/sync-conflict-resolution-service.ts',
  'tests/sync-conflict-resolution-postgres.test.ts',
];

for (const file of files) {
  const formatted = execFileSync('npx', ['prettier', file], {
    encoding: 'utf8',
  });
  process.stdout.write(`===FILE:${file}===\n`);
  process.stdout.write(formatted);
  process.stdout.write(`===END:${file}===\n`);
}
process.exitCode = 1;
