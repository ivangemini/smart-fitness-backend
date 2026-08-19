import { execFileSync } from 'node:child_process';
import process from 'node:process';

const diagnosticTargets = [
  'src/repositories/knowledge-read-repository.ts',
  'src/routes/knowledge/index.test.ts',
  'src/schema/knowledge/content.ts',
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
