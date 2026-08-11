import { execFileSync } from 'node:child_process';
import process from 'node:process';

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
