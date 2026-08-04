import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';

const target = 'src/operations/staging-managed-media-cleanup-evidence.ts';

execFileSync('npx', ['prettier', '--write', target], {
  stdio: 'inherit',
});

process.stdout.write(`${readFileSync(target).toString('base64')}\n`);
process.exit(1);
