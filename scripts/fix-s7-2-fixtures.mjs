import { readFileSync, writeFileSync } from 'node:fs';

const path = 'src/services/social-media/social-media-service.test.ts';
const source = readFileSync(path, 'utf8');
const expected = `      stateReasonCode: null,
      processingToken: null,`;
const replacement = `      stateReasonCode: null,
      quarantineObjectKey: null,
      uploadExpiresAt: null,
      declaredMediaType: null,
      declaredByteSize: null,
      uploadAttemptCount: 0,
      validationVersion: null,
      validatedMediaType: null,
      validatedByteSize: null,
      sourceWidth: null,
      sourceHeight: null,
      sourcePixelCount: null,
      sourceSha256: null,
      processingToken: null,`;

if (!source.includes(expected)) {
  throw new Error('S7.1 media lifecycle fixture shape was not found');
}
writeFileSync(path, source.replace(expected, replacement));
