import { Writable } from 'node:stream';

import pino from 'pino';
import { describe, expect, it } from 'vitest';

import {
  createFastifyLoggerOptions,
  LOG_REDACTION_CENSOR,
  LOG_REDACTION_PATHS,
} from '../src/plugins/logger.js';

const flush = async () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve);
  });

describe('structured logger privacy boundary', () => {
  it('configures Fastify with the reviewed redaction contract', () => {
    expect(createFastifyLoggerOptions('info')).toEqual({
      logger: {
        level: 'info',
        redact: {
          paths: [...LOG_REDACTION_PATHS],
          censor: LOG_REDACTION_CENSOR,
        },
      },
    });
  });

  it('removes headers, bodies, passwords, tokens and provider keys', async () => {
    const chunks: string[] = [];
    const destination = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(String(chunk));
        callback();
      },
    });
    const logger = pino(
      {
        redact: {
          paths: [...LOG_REDACTION_PATHS],
          censor: LOG_REDACTION_CENSOR,
        },
      },
      destination,
    );

    const secrets = [
      'authorization-secret',
      'cookie-secret',
      'request-health-record',
      'response-health-record',
      'root-password-secret',
      'nested-password-secret',
      'access-token-secret',
      'refresh-token-secret',
      'provider-api-key-secret',
    ];

    logger.info({
      req: {
        headers: {
          authorization: secrets[0],
          cookie: secrets[1],
        },
        body: { bodyMassKg: secrets[2] },
      },
      response: {
        body: { recommendation: secrets[3] },
        headers: { 'set-cookie': secrets[1] },
      },
      password: secrets[4],
      credentials: {
        password: secrets[5],
        accessToken: secrets[6],
        refreshToken: secrets[7],
        providerApiKey: secrets[8],
      },
      requestId: 'request-1',
      statusCode: 401,
    });
    await flush();

    const output = chunks.join('');
    expect(output).toContain(LOG_REDACTION_CENSOR);
    expect(output).toContain('request-1');
    expect(output).toContain('401');
    for (const secret of secrets) {
      expect(output).not.toContain(secret);
    }
  });

  it('does not use removal mode that can hide whether a field was redacted', () => {
    expect(LOG_REDACTION_CENSOR).not.toBe('');
    expect(LOG_REDACTION_CENSOR).toBe('[REDACTED]');
    expect(LOG_REDACTION_PATHS).toContain('req.body');
    expect(LOG_REDACTION_PATHS).toContain('response.body');
    expect(LOG_REDACTION_PATHS).toContain('*.providerApiKey');
  });
});
