import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';

const targets = [
  'src/operations/staging-managed-media-delivery-observation.ts',
  'tests/staging-managed-media-delivery-observation.test.ts',
];

execFileSync('npx', ['prettier', '--write', ...targets], {
  stdio: 'inherit',
});

for (const target of targets) {
  const encoded = readFileSync(target).toString('base64');
  process.stdout.write(`BEGIN_FORMATTED_FILE ${target}\n`);
  process.stdout.write(`${encoded}\n`);
  process.stdout.write(`END_FORMATTED_FILE ${target}\n`);
}

process.exit(1);
