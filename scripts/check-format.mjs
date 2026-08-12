import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';

const diagnosticTargets = [
  'src/services/social-story-expansion/social-story-reply-service.ts',
  'tests/social-story-expansion.test.ts',
];

execFileSync('npx', ['prettier', '--write', ...diagnosticTargets], {
  stdio: 'inherit',
});
for (const file of diagnosticTargets) {
  process.stdout.write(`\n===== PRETTIER:${file} =====\n`);
  process.stdout.write(readFileSync(file, 'utf8'));
  process.stdout.write(`\n===== END:${file} =====\n`);
}
process.exit(1);
