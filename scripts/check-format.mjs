import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';

const file = 'src/operations/staging-managed-media-moderation-recovery.ts';

execFileSync('npx', ['prettier', '--write', file], {
  stdio: 'inherit',
});

const encoded = readFileSync(file).toString('base64');
process.stdout.write(`AGENT_FORMAT_BEGIN ${file}\n`);
process.stdout.write(`${encoded}\n`);
process.stdout.write(`AGENT_FORMAT_END ${file}\n`);
process.exitCode = 1;
