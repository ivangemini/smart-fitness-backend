import { z } from 'zod';

import { SOCIAL_REPORT_REASON_CODES } from '../../schema/social-reports.js';

export const createSocialReportBodySchema = z
  .object({
    reason: z.enum(SOCIAL_REPORT_REASON_CODES),
  })
  .strict();
