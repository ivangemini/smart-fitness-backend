import { describe, expect, it } from 'vitest';

import { DATA_ACCESS_EXPORT_COACH_SURFACE_ID } from '../src/privacy/data-access-export-coach-projection.js';
import { DATA_ACCESS_EXPORT_HEALTH_SURFACE_ID } from '../src/privacy/data-access-export-health-projection.js';
import { DATA_ACCESS_EXPORT_NUTRITION_SURFACE_ID } from '../src/privacy/data-access-export-nutrition-projection.js';
import {
  DATA_ACCESS_EXPORT_TABLE_POLICIES,
  type DataAccessExportSurfaceId,
} from '../src/privacy/data-access-export-preparation.js';
import { DATA_ACCESS_EXPORT_PROFILE_SURFACE_ID } from '../src/privacy/data-access-export-profile-projection.js';
import { DATA_ACCESS_EXPORT_PROGRESS_SURFACE_ID } from '../src/privacy/data-access-export-progress-projection.js';
import { DATA_ACCESS_EXPORT_SOCIAL_SURFACE_ID } from '../src/privacy/data-access-export-social-complete-projection.js';
import { DATA_ACCESS_EXPORT_WORKOUTS_SURFACE_ID } from '../src/privacy/data-access-export-workouts-projection.js';

const IMPLEMENTED_PROJECTION_SURFACE_IDS = [
  DATA_ACCESS_EXPORT_PROFILE_SURFACE_ID,
  DATA_ACCESS_EXPORT_PROGRESS_SURFACE_ID,
  DATA_ACCESS_EXPORT_HEALTH_SURFACE_ID,
  DATA_ACCESS_EXPORT_NUTRITION_SURFACE_ID,
  DATA_ACCESS_EXPORT_WORKOUTS_SURFACE_ID,
  DATA_ACCESS_EXPORT_COACH_SURFACE_ID,
  DATA_ACCESS_EXPORT_SOCIAL_SURFACE_ID,
] as const satisfies readonly DataAccessExportSurfaceId[];

describe('data access export projection registry alignment', () => {
  it('keeps every implemented projection on a registered candidate surface', () => {
    const candidateSurfaceIds = new Set(
      DATA_ACCESS_EXPORT_TABLE_POLICIES.filter(
        (policy) => policy.disposition === 'candidate_export',
      ).map((policy) => policy.surfaceId),
    );

    expect(IMPLEMENTED_PROJECTION_SURFACE_IDS).toEqual([
      'profile_and_account_metadata',
      'progress_measurements_and_weight',
      'limitations_recovery_and_safety_context',
      'nutrition_and_meal_data',
      'workouts_programs_and_exercises',
      'coach_reviews_proposals_and_run_history',
      'social_relationships_and_account_activity',
    ]);

    for (const surfaceId of IMPLEMENTED_PROJECTION_SURFACE_IDS) {
      expect(candidateSurfaceIds.has(surfaceId)).toBe(true);
    }
  });
});
