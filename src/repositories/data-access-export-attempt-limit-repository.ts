import { sql } from 'drizzle-orm';

import { BaseRepository } from './base.js';
import { dataAccessExportAttemptLimits } from '../schema/data-access-export-attempt-limits.js';

export type ConsumeDataAccessExportAttemptInput = {
  userId: string;
  policyKey: string;
  windowSeconds: number;
  windowStartedAt: Date;
  maxAttempts: number;
};

export type DataAccessExportAttemptUsage = {
  requestCount: number;
};

export class DataAccessExportAttemptLimitRepository extends BaseRepository {
  async consume(
    input: ConsumeDataAccessExportAttemptInput,
  ): Promise<DataAccessExportAttemptUsage> {
    return this.execute(async () => {
      const cappedCount = input.maxAttempts + 1;
      const [usage] = await this.db
        .insert(dataAccessExportAttemptLimits)
        .values({
          userId: input.userId,
          policyKey: input.policyKey,
          windowSeconds: input.windowSeconds,
          windowStartedAt: input.windowStartedAt,
          requestCount: 1,
        })
        .onConflictDoUpdate({
          target: [
            dataAccessExportAttemptLimits.userId,
            dataAccessExportAttemptLimits.policyKey,
          ],
          set: {
            windowSeconds: input.windowSeconds,
            windowStartedAt: input.windowStartedAt,
            requestCount: sql<number>`case
              when ${dataAccessExportAttemptLimits.windowSeconds} = ${input.windowSeconds}
                and ${dataAccessExportAttemptLimits.windowStartedAt} = ${input.windowStartedAt}
              then least(${dataAccessExportAttemptLimits.requestCount} + 1, ${cappedCount})
              else 1
            end`,
            updatedAt: sql`now()`,
          },
        })
        .returning({
          requestCount: dataAccessExportAttemptLimits.requestCount,
        });

      if (!usage) throw new Error('Data export attempt usage was not returned');
      return usage;
    }, 'Failed to consume data export attempt limit');
  }
}
