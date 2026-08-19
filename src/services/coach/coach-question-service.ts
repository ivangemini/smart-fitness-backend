import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import {
  DEFAULT_COACH_QUESTION_SCOPES,
  answerCoachQuestion,
  routeCoachQuestion,
  type CoachQuestionAnswerOutput,
  type CoachQuestionIntent,
  type CoachQuestionRouterOutput,
  type CoachQuestionScope,
  type StructuredModelClient,
} from '../../modules/coach/agents/index.js';
import { buildNutritionCoachContext } from '../../modules/coach/context/nutrition-context-builder.js';
import { buildSafetyRecoveryContext } from '../../modules/coach/context/safety-recovery-context-builder.js';
import { buildStrengthCoachContext } from '../../modules/coach/context/strength-context-builder.js';
import { buildGoalQuestionEvidence } from '../../modules/coach/question-goal-evidence.js';
import {
  buildLabsMarkerHistoryQuestionEvidence,
  buildLabsOverviewQuestionEvidence,
} from '../../modules/coach/question-labs-evidence.js';
import { buildCoachQuestionEvidence } from '../../modules/coach/question-evidence.js';
import {
  createRepositoryLayer,
  type RepositoryLayer,
} from '../../repositories/index.js';
import { LabCoachToolService } from '../labs/lab-coach-tool-service.js';

export const COACH_QUESTION_RESPONSE_SCHEMA_VERSION = 1 as const;

type CoachQuestionUnsupportedReason = NonNullable<
  CoachQuestionRouterOutput['unsupportedReason']
>;

export type CoachQuestionResponse =
  | {
      schemaVersion: typeof COACH_QUESTION_RESPONSE_SCHEMA_VERSION;
      status: 'answered';
      intent: CoachQuestionIntent;
      scopes: CoachQuestionScope[];
      answer: CoachQuestionAnswerOutput;
    }
  | {
      schemaVersion: typeof COACH_QUESTION_RESPONSE_SCHEMA_VERSION;
      status: 'unsupported';
      reason: CoachQuestionUnsupportedReason;
    };

export type CoachQuestionService = {
  askQuestion(userId: string, question: string): Promise<CoachQuestionResponse>;
};

export const createCoachQuestionService = (
  db: Database,
  options: {
    modelClient: StructuredModelClient;
    repositories?: RepositoryLayer;
    now?: () => Date;
    availableScopes?: readonly CoachQuestionScope[];
  },
): CoachQuestionService => {
  const repositories = options.repositories ?? createRepositoryLayer(db);
  const now = options.now ?? (() => new Date());
  const availableScopes = [
    ...(options.availableScopes ?? DEFAULT_COACH_QUESTION_SCOPES),
  ];
  const labs = new LabCoachToolService({
    reads: repositories.labReads,
    comparison: {
      compare: async () => {
        throw new AppError(
          500,
          'COACH_QUESTION_LABS_COMPARISON_UNAVAILABLE',
          'Lab panel comparison is not available in the question evidence path',
        );
      },
    },
  });

  const askQuestion = async (
    userId: string,
    question: string,
  ): Promise<CoachQuestionResponse> => {
    const routed = await routeCoachQuestion({
      client: options.modelClient,
      question,
      availableScopes,
    });

    if (routed.route.intent === 'unsupported') {
      if (!routed.route.unsupportedReason) {
        throw new AppError(
          502,
          'COACH_QUESTION_ROUTER_INVALID_UNSUPPORTED_REASON',
          'Question router omitted the unsupported reason',
        );
      }
      return {
        schemaVersion: COACH_QUESTION_RESPONSE_SCHEMA_VERSION,
        status: 'unsupported',
        reason: routed.route.unsupportedReason,
      };
    }

    const selectedScopes = new Set(routed.route.scopes);
    const generatedAt = now();
    const [
      strengthContext,
      nutritionContext,
      safetyContext,
      labsEvidence,
      goalEvidence,
    ] = await Promise.all([
      selectedScopes.has('strength')
        ? buildStrengthCoachContext(
            repositories.strengthContext,
            { userId },
            generatedAt,
          )
        : Promise.resolve(undefined),
      selectedScopes.has('nutrition')
        ? buildNutritionCoachContext(
            repositories.nutritionContext,
            { userId },
            generatedAt,
          )
        : Promise.resolve(undefined),
      selectedScopes.has('safety_recovery')
        ? buildSafetyRecoveryContext(
            {
              listActiveLimitations: (requestedUserId) =>
                repositories.userLimitations.listActiveForUser(
                  requestedUserId,
                ),
              listRecentCheckIns: (requestedUserId, since, limit) =>
                repositories.recoveryCheckIns.listRecentForUser(
                  requestedUserId,
                  since,
                  limit,
                ),
            },
            { userId },
            generatedAt,
          )
        : Promise.resolve(undefined),
      selectedScopes.has('labs')
        ? routed.route.intent === 'labs_marker_history'
          ? routed.route.labMarkerId
            ? labs
                .getBiomarkerHistory({
                  userId,
                  markerId: routed.route.labMarkerId,
                  limit: 50,
                })
                .then(buildLabsMarkerHistoryQuestionEvidence)
            : Promise.reject(
                new AppError(
                  502,
                  'COACH_QUESTION_ROUTER_MISSING_LAB_MARKER',
                  'Labs marker-history route omitted the marker id',
                ),
              )
          : labs
              .getLabResults({ userId, limit: 50 })
              .then(buildLabsOverviewQuestionEvidence)
        : Promise.resolve(undefined),
      selectedScopes.has('goal')
        ? buildGoalQuestionEvidence(
            {
              profileAndWeight: repositories.nutritionContext,
              training: repositories.strengthContext,
            },
            userId,
            generatedAt,
          )
        : Promise.resolve(undefined),
    ]);

    const evidence = Object.assign(
      buildCoachQuestionEvidence({
        route: routed.route,
        ...(strengthContext ? { strengthContext } : {}),
        ...(nutritionContext ? { nutritionContext } : {}),
        ...(safetyContext ? { safetyContext } : {}),
      }),
      labsEvidence ? { labs: labsEvidence } : {},
      goalEvidence ? { goal: goalEvidence } : {},
    );
    const answered = await answerCoachQuestion({
      client: options.modelClient,
      question,
      route: routed.route,
      evidence,
    });

    return {
      schemaVersion: COACH_QUESTION_RESPONSE_SCHEMA_VERSION,
      status: 'answered',
      intent: routed.route.intent,
      scopes: [...routed.route.scopes],
      answer: answered.answer,
    };
  };

  return { askQuestion };
};
