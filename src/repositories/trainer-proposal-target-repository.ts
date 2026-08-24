import { and, eq, isNull } from 'drizzle-orm';

import { workoutTemplates } from '../schema/fitness/workout-templates.js';
import { BaseRepository } from './base.js';

export class TrainerProposalTargetRepository extends BaseRepository {
  async getWorkoutTemplate(clientUserId: string, targetId: string) {
    return this.execute(async () => {
      const [row] = await this.db
        .select({
          id: workoutTemplates.id,
          revision: workoutTemplates.revision,
          name: workoutTemplates.name,
          goal: workoutTemplates.goal,
          difficulty: workoutTemplates.difficulty,
          durationWeeks: workoutTemplates.durationWeeks,
          cadencePerWeek: workoutTemplates.cadencePerWeek,
        })
        .from(workoutTemplates)
        .where(
          and(
            eq(workoutTemplates.id, targetId),
            eq(workoutTemplates.userId, clientUserId),
            isNull(workoutTemplates.deletedAt),
          ),
        )
        .limit(1);
      return row ?? null;
    }, 'Failed to load trainer proposal target');
  }
}
