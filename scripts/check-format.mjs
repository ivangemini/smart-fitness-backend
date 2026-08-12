import { execFileSync } from 'node:child_process';
import process from 'node:process';

const diagnosticTargets = [
  'src/services/social-story-expansion/social-story-reply-service.ts',
  'tests/social-story-expansion.test.ts',
];

execFileSync('npx', ['prettier', '--write', ...diagnosticTargets], {
  stdio: 'inherit',
});
execFileSync('git', ['diff', '--', ...diagnosticTargets], {
  stdio: 'inherit',
});
process.exit(1);
