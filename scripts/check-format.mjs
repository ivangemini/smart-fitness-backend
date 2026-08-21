import { execFileSync } from 'node:child_process';

execFileSync('npx', ['prettier', 'tests/admin-contracts.test.ts'], {
  stdio: 'inherit',
});

process.exit(1);
