import { execFileSync } from 'node:child_process';
import process from 'node:process';

const files = [
  'src/operations/staging-password-reset-composition.ts',
  'tests/staging-password-reset-composition.test.ts',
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
