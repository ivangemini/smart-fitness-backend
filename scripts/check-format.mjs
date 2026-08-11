import { execFileSync } from 'node:child_process';

const targets = [
  'src/services/social-graph/social-graph-service.ts',
  'tests/social-story-likes.test.ts',
];

execFileSync('npx', ['prettier', '--write', ...targets], {
  stdio: 'inherit',
});
execFileSync('git', ['diff', '--', ...targets], {
  stdio: 'inherit',
});
process.exitCode = 1;
