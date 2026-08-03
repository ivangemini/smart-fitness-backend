import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';

const files = [
  'src/operations/staging-managed-media-moderation-composition.ts',
  'src/operations/staging-managed-media-moderation-runtime-binding.ts',
  'tests/staging-managed-media-moderation-runtime-binding.test.ts',
  'tests/staging-managed-media-moderation-runtime-composition.test.ts',
];

execFileSync('npx', ['prettier', '--write', ...files], {
  stdio: 'inherit',
});

for (const file of files) {
  const encoded = readFileSync(file).toString('base64');
  process.stdout.write(`AGENT_FORMAT_BEGIN ${file}\n`);
  process.stdout.write(`${encoded}\n`);
  process.stdout.write(`AGENT_FORMAT_END ${file}\n`);
}

process.exitCode = 1;
