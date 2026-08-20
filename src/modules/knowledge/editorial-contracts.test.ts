import { describe, expect, it } from 'vitest';

import {
  knowledgeEditorialClaimVerificationSchema,
  knowledgeEditorialQuizValidationSchema,
} from './editorial-contracts.js';

describe('Knowledge editorial provider contracts', () => {
  it('rejects a supported claim verification without supporting sources', () => {
    const result = knowledgeEditorialClaimVerificationSchema.safeParse({
      claimId: 'claim_1',
      verdict: 'supported',
      supportingSourceIds: [],
      issueCodes: [],
    });

    expect(result.success).toBe(false);
  });

  it('rejects a supported claim verification with issue codes', () => {
    const result = knowledgeEditorialClaimVerificationSchema.safeParse({
      claimId: 'claim_1',
      verdict: 'supported',
      supportingSourceIds: ['11111111-1111-4111-8111-111111111111'],
      issueCodes: ['insufficient_evidence'],
    });

    expect(result.success).toBe(false);
  });

  it('rejects a valid quiz validation with issue codes', () => {
    const result = knowledgeEditorialQuizValidationSchema.safeParse({
      quizItemId: 'quiz_1',
      verdict: 'valid',
      issueCodes: ['multiple_correct_answers'],
    });

    expect(result.success).toBe(false);
  });
});
