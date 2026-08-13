import { describe, expect, it } from 'vitest';

import { createLabInterpretationCapability } from './interpretation-capability.js';

describe('lab interpretation capability', () => {
  it('is unavailable without an execution provider', () => {
    expect(createLabInterpretationCapability()).toEqual({
      available: false,
      provider: null,
    });
  });

  it('reports availability only when an execution provider is supplied', () => {
    const provider = {
      async run() {
        throw new Error('not executed');
      },
    };

    const capability = createLabInterpretationCapability(provider);
    expect(capability.available).toBe(true);
    expect(capability.provider).toBe(provider);
  });
});
