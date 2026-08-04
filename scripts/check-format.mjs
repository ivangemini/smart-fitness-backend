import { execFileSync } from 'node:child_process';
import process from 'node:process';

const formatted = execFileSync(
  'npx',
  ['prettier', 'src/routes/sync/index.ts'],
  { encoding: 'utf8' },
);
process.stdout.write('===FILE:src/routes/sync/index.ts===\n');
process.stdout.write(formatted);
process.stdout.write('===END:src/routes/sync/index.ts===\n');
process.exitCode = 1;
