import { PRIVATE_LAB_DOCUMENT_KEY_PREFIX } from '../object-storage/index.js';
import type { LabDocumentExtractionRequest } from './contracts.js';

export type LabDocumentMediaType = LabDocumentExtractionRequest['mediaType'];

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const EXTENSION_BY_MEDIA_TYPE: Readonly<Record<LabDocumentMediaType, string>> =
  {
    'application/pdf': 'pdf',
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/heic': 'heic',
  };

const requireUuid = (value: string, label: string): string => {
  if (!UUID_PATTERN.test(value)) {
    throw new Error(`${label} must be a UUID`);
  }
  return value.toLowerCase();
};

export function buildPrivateLabDocumentObjectKey(input: {
  userId: string;
  documentId: string;
  mediaType: LabDocumentMediaType;
}): string {
  const userId = requireUuid(input.userId, 'userId');
  const documentId = requireUuid(input.documentId, 'documentId');
  const extension = EXTENSION_BY_MEDIA_TYPE[input.mediaType];

  return `${PRIVATE_LAB_DOCUMENT_KEY_PREFIX}${userId}/${documentId}/source.${extension}`;
}
