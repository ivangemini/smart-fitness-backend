import {
  ProviderHttpTransportError,
  type ProviderHttpResponse,
} from './contracts.js';

export const PROVIDER_HTTP_CIRCUIT_STATES = [
  'closed',
  'open',
  'half_open',
] as const;
export type ProviderHttpCircuitState =
  (typeof PROVIDER_HTTP_CIRCUIT_STATES)[number];

export type ProviderHttpCircuitBreakerOptions = {
  failureThreshold: number;
  openMs: number;
  now?: () => number;
};

export type ProviderHttpCircuitSnapshot = {
  state: ProviderHttpCircuitState;
  consecutiveFailures: number;
  retryAfterMs: number;
};

const assertBoundedInteger = (
  value: number,
  minimum: number,
  maximum: number,
): void => {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new ProviderHttpTransportError('invalid_request');
  }
};

export class ProviderHttpCircuitBreaker {
  private readonly failureThreshold: number;
  private readonly openMs: number;
  private readonly now: () => number;
  private consecutiveFailures = 0;
  private openUntil: number | null = null;
  private probeInFlight = false;

  constructor(options: ProviderHttpCircuitBreakerOptions) {
    assertBoundedInteger(options.failureThreshold, 1, 10);
    assertBoundedInteger(options.openMs, 1_000, 5 * 60 * 1000);
    this.failureThreshold = options.failureThreshold;
    this.openMs = options.openMs;
    this.now = options.now ?? Date.now;
  }

  snapshot(): ProviderHttpCircuitSnapshot {
    const now = this.now();
    if (this.openUntil === null) {
      return {
        state: 'closed',
        consecutiveFailures: this.consecutiveFailures,
        retryAfterMs: 0,
      };
    }
    if (now < this.openUntil) {
      return {
        state: 'open',
        consecutiveFailures: this.consecutiveFailures,
        retryAfterMs: this.openUntil - now,
      };
    }
    return {
      state: 'half_open',
      consecutiveFailures: this.consecutiveFailures,
      retryAfterMs: 0,
    };
  }

  async execute<T extends ProviderHttpResponse>(
    operation: () => Promise<T>,
  ): Promise<T> {
    const now = this.now();
    let probe = false;
    if (this.openUntil !== null) {
      if (now < this.openUntil || this.probeInFlight) {
        throw new ProviderHttpTransportError('circuit_open');
      }
      probe = true;
      this.probeInFlight = true;
    }

    try {
      const response = await operation();
      if (response.classification === 'retryable_failure') {
        this.recordRetryableFailure(probe);
      } else {
        this.reset();
      }
      return response;
    } catch (error) {
      if (
        error instanceof ProviderHttpTransportError &&
        error.retryable &&
        error.code !== 'circuit_open'
      ) {
        this.recordRetryableFailure(probe);
      } else if (probe) {
        this.open();
      }
      throw error;
    } finally {
      if (probe) this.probeInFlight = false;
    }
  }

  private recordRetryableFailure(probe: boolean): void {
    this.consecutiveFailures = probe
      ? this.failureThreshold
      : Math.min(this.failureThreshold, this.consecutiveFailures + 1);
    if (probe || this.consecutiveFailures >= this.failureThreshold) {
      this.open();
    }
  }

  private open(): void {
    this.openUntil = this.now() + this.openMs;
  }

  private reset(): void {
    this.consecutiveFailures = 0;
    this.openUntil = null;
  }
}
