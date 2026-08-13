import type { LabDocumentStatus } from './contracts.js';

const ALLOWED_TRANSITIONS: Readonly<
  Record<LabDocumentStatus, readonly LabDocumentStatus[]>
> = {
  pending_upload: ['uploaded', 'failed'],
  uploaded: ['processing', 'failed'],
  processing: ['review_required', 'failed'],
  review_required: ['processing', 'confirmed'],
  confirmed: [],
  failed: ['processing'],
};

export class InvalidLabDocumentTransitionError extends Error {
  readonly from: LabDocumentStatus;
  readonly to: LabDocumentStatus;

  constructor(from: LabDocumentStatus, to: LabDocumentStatus) {
    super(`Invalid lab document status transition: ${from} -> ${to}`);
    this.name = 'InvalidLabDocumentTransitionError';
    this.from = from;
    this.to = to;
  }
}

export function canTransitionLabDocument(
  from: LabDocumentStatus,
  to: LabDocumentStatus,
): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertLabDocumentTransition(
  from: LabDocumentStatus,
  to: LabDocumentStatus,
): void {
  if (!canTransitionLabDocument(from, to)) {
    throw new InvalidLabDocumentTransitionError(from, to);
  }
}
