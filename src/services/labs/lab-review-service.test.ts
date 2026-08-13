import { describe, expect, it, vi } from 'vitest';

import type { LabDocumentRow, LabResultDraftRow } from '../../schema/labs.js';
import { LabReviewService, type LabReviewStore } from './lab-review-service.js';

const reviewDocument = {
  id: '11111111-1111-4111-8111-111111111111',
  userId: '22222222-2222-4222-8222-222222222222',
  status: 'review_required',
} as LabDocumentRow;

const excludedDraft = {
  id: '33333333-3333-4333-8333-333333333333',
  documentId: reviewDocument.id,
  reviewState: 'excluded',
} as LabResultDraftRow;

const createStore = (drafts: LabResultDraftRow[]): LabReviewStore => ({
  getOwnedDocument: vi.fn(async () => reviewDocument),
  listOwnedDrafts: vi.fn(async () => drafts),
  updateOwnedDraftReview: vi.fn(async () => null),
  confirmOwnedDocument: vi.fn(async () => reviewDocument),
});

describe('LabReviewService confirmation integrity', () => {
  it('rejects a document with no extracted result rows', async () => {
    const store = createStore([]);
    const service = new LabReviewService(store);

    await expect(
      service.confirmDocument(
        reviewDocument.userId,
        reviewDocument.id,
        new Date('2026-08-13T00:00:00.000Z'),
      ),
    ).rejects.toMatchObject({ code: 'LAB_REVIEW_INCOMPLETE' });
    expect(store.confirmOwnedDocument).not.toHaveBeenCalled();
  });

  it('rejects a document when every extracted row was excluded', async () => {
    const store = createStore([excludedDraft]);
    const service = new LabReviewService(store);

    await expect(
      service.confirmDocument(
        reviewDocument.userId,
        reviewDocument.id,
        new Date('2026-08-13T00:00:00.000Z'),
      ),
    ).rejects.toMatchObject({ code: 'LAB_REVIEW_INCOMPLETE' });
    expect(store.confirmOwnedDocument).not.toHaveBeenCalled();
  });
});
