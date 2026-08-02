import { describe, expect, it } from 'vitest';

import { coachRunHistoryQuerySchema } from './schemas.js';

describe('Coach run history query', () => {
  it('uses a bounded default and accepts supported filters', () => {
    expect(coachRunHistoryQuerySchema.parse({})).toEqual({ limit: 30 });
    expect(
      coachRunHistoryQuerySchema.parse({
        limit: '50',
        domain: 'combined',
        status: 'completed',
      }),
    ).toEqual({ limit: 50, domain: 'combined', status: 'completed' });
  });

  it('rejects unbounded, unknown, and unsupported values', () => {
    expect(() => coachRunHistoryQuerySchema.parse({ limit: 0 })).toThrow();
    expect(() => coachRunHistoryQuerySchema.parse({ limit: 101 })).toThrow();
    expect(() =>
      coachRunHistoryQuerySchema.parse({ domain: 'medical' }),
    ).toThrow();
    expect(() =>
      coachRunHistoryQuerySchema.parse({ status: 'deleted' }),
    ).toThrow();
  });
});
