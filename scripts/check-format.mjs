import { execFileSync } from 'node:child_process';
import process from 'node:process';

const diagnosticTargets = [
  'src/modules/knowledge/editorial-contracts.ts',
  'src/modules/knowledge/editorial-orchestrator.test.ts',
  'src/modules/knowledge/editorial-readiness.ts',
];

execFileSync('npx', ['prettier', '--write', ...diagnosticTargets], {
  stdio: 'inherit',
});
execFileSync(
  'git',
  ['--no-pager', 'diff', '--no-ext-diff', '--', ...diagnosticTargets],
  { stdio: 'inherit' },
);

process.exit(1);
