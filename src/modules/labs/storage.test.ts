import { describe, expect, it } from 'vitest';

import { assertPrivateLabDocumentObjectKey } from '../object-storage/index.js';
import { buildPrivateLabDocumentObjectKey } from './storage.js';

const userId = '11111111-1111-4111-8111-111111111111';
const documentId = '22222222-2222-4222-8222-222222222222';

describe('Labs private document object keys', () => {
  it('builds an owner- and document-scoped private key', () => {
    const key = buildPrivateLabDocumentObjectKey({
      userId,
      documentId,
      mediaType: 'application/pdf',
    });

    expect(key).toBe(
      'private/labs/v1/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/source.pdf',
    );
    expect(() => assertPrivateLabDocumentObjectKey(key)).not.toThrow();
  });

  it('rejects values that could escape the managed namespace', () => {
    expect(() =>
      buildPrivateLabDocumentObjectKey({
        userId: '../other-user',
        documentId,
        mediaType: 'image/png',
      }),
    ).toThrow('userId must be a UUID');
  });
});
