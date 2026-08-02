import { describe, expect, it } from 'vitest';

import {
  CONTENT_MODERATION_POLICY_VERSION,
  CONTENT_MODERATION_SCHEMA_VERSION,
  type ContentModerationProvider,
} from '../content-moderation/index.js';
import { moderateCalibrationOcrText } from './text-moderation.js';

const completedProvider = (
  categories: unknown[] = [],
): ContentModerationProvider => ({
  moderateText: async () => ({
    status: 'completed',
    provider: 'synthetic_text',
    model: 'test',
    latencyMs: 1,
    output: {
      schemaVersion: CONTENT_MODERATION_SCHEMA_VERSION,
      policyVersion: CONTENT_MODERATION_POLICY_VERSION,
      categories,
    },
  }),
});

describe('calibration OCR text moderation', () => {
  it('uses deterministic preprocessing when enforcement is disabled', async () => {
    await expect(
      moderateCalibrationOcrText(
        'send crypto send crypto send crypto send crypto send crypto',
        {
          enforcementEnabled: false,
          maxAttempts: 2,
        },
      ),
    ).resolves.toMatchObject({
      decision: 'reject',
      terminalState: 'completed',
      attempts: 0,
      retryable: false,
    });
  });

  it('applies provider signals through the existing text policy', async () => {
    await expect(
      moderateCalibrationOcrText('ordinary label', {
        enforcementEnabled: true,
        maxAttempts: 2,
        provider: completedProvider([
          {
            category: 'personal_data',
            confidence: 'high',
            severity: 'high',
            reasonCodes: ['personal_data_exposure'],
          },
        ]),
      }),
    ).resolves.toMatchObject({
      decision: 'reject',
      terminalState: 'completed',
      attempts: 1,
      failureCode: null,
    });
  });

  it('retries only retryable provider failures', async () => {
    let calls = 0;
    const provider: ContentModerationProvider = {
      moderateText: async () => {
        calls += 1;
        return calls === 1
          ? {
              status: 'retryable_failure',
              failureCode: 'provider_retry_exhausted',
              retryable: true,
              latencyMs: 1,
            }
          : {
              status: 'completed',
              provider: 'synthetic_text',
              model: 'test',
              latencyMs: 1,
              output: {
                schemaVersion: CONTENT_MODERATION_SCHEMA_VERSION,
                policyVersion: CONTENT_MODERATION_POLICY_VERSION,
                categories: [],
              },
            };
      },
    };

    await expect(
      moderateCalibrationOcrText('ordinary label', {
        enforcementEnabled: true,
        maxAttempts: 2,
        provider,
      }),
    ).resolves.toMatchObject({
      decision: 'allow',
      terminalState: 'completed',
      attempts: 2,
    });
    expect(calls).toBe(2);
  });

  it('fails closed for absent and invalid provider output', async () => {
    await expect(
      moderateCalibrationOcrText('ordinary label', {
        enforcementEnabled: true,
        maxAttempts: 2,
      }),
    ).resolves.toMatchObject({
      decision: 'review_required',
      terminalState: 'unavailable',
      failureCode: 'provider_unavailable',
      attempts: 0,
      retryable: true,
    });

    await expect(
      moderateCalibrationOcrText('ordinary label', {
        enforcementEnabled: true,
        maxAttempts: 1,
        provider: completedProvider([{ unknown: true }]),
      }),
    ).resolves.toMatchObject({
      decision: 'review_required',
      terminalState: 'invalid_result',
      failureCode: 'provider_invalid_result',
      attempts: 1,
      retryable: false,
    });
  });

  it('does not reflect OCR text or provider details in outcomes', async () => {
    const sensitive = 'private OCR plaintext';
    const outcome = await moderateCalibrationOcrText(sensitive, {
      enforcementEnabled: true,
      maxAttempts: 1,
      provider: {
        moderateText: async () => ({
          status: 'failed',
          failureCode: 'provider_non_retryable_failure',
          retryable: false,
          latencyMs: 1,
          provider: 'private-provider-name',
          model: 'private-model-name',
        }),
      },
    });
    const serialized = JSON.stringify(outcome);

    expect(serialized).not.toContain(sensitive);
    expect(serialized).not.toContain('private-provider-name');
    expect(serialized).not.toContain('private-model-name');
  });
});
