import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';

const targets = [
  'src/operations/staging-managed-media-delivery-recovery-composition-runtime.ts',
  'src/operations/staging-managed-media-delivery-recovery-composition.ts',
  'tests/staging-managed-media-delivery-recovery-composition-runtime.test.ts',
  'tests/staging-managed-media-delivery-recovery-composition.test.ts',
];

execFileSync('npx', ['prettier', '--write', ...targets], {
  stdio: 'inherit',
});

for (const path of targets) {
  const encoded = readFileSync(path).toString('base64');
  process.stdout.write(
    `BEGIN_FORMATTED_FILE ${path}\n${encoded}\nEND_FORMATTED_FILE ${path}\n`,
  );
}

process.exit(1);
