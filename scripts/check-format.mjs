import { execFileSync } from 'node:child_process';
import process from 'node:process';

execFileSync(
  'npx',
  [
    'prettier',
    'tests/admin-refresh-rejection-contract.test.ts',
    'tests/admin-system-health-auth-contract.test.ts',
  ],
  { stdio: 'inherit' },
);

process.exit(1);
