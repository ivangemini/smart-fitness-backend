import type { FastifyInstance } from 'fastify';

import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import {
  getAdminPrincipal,
  requireAdminPermission,
} from '../../plugins/admin.js';
import { recordAdminAuditEvent } from '../../services/admin/access-control.js';
import {
  createSocialModerationRestrictionService,
  SocialModerationRestrictionServiceError,
} from '../../services/social-moderation-restriction/index.js';
import {
  createSocialModerationService,
  SocialModerationServiceError,
} from '../../services/social-moderation/index.js';
import {
  adminWriteSocialReportParamsSchema,
  adminWriteSocialReportsQuerySchema,
  adminWriteSocialRestrictionSchema,
  adminWriteSocialTransitionSchema,
} from './write-schemas.js';

type RequestServerContext = { db: Database };
const getDb = (server: unknown): Database =>
  (server as unknown as RequestServerContext).db;

const rethrowModerationError = (error: unknown): never => {
  if (error instanceof SocialModerationServiceError) {
    if (error.code === 'SOCIAL_MODERATION_INVALID_INPUT') {
      throw new AppError(400, error.code, 'Invalid moderation request');
    }
    if (error.code === 'SOCIAL_MODERATION_REPORT_NOT_FOUND') {
      throw new AppError(404, error.code, 'Social report was not found');
    }
    throw new AppError(
      409,
      error.code,
      'Moderation state changed or transition is invalid',
    );
  }
  throw error;
};

const rethrowRestrictionError = (error: unknown): never => {
  if (error instanceof SocialModerationRestrictionServiceError) {
    if (error.code === 'SOCIAL_MODERATION_RESTRICTION_INVALID_INPUT') {
      throw new AppError(400, error.code, 'Invalid restriction request');
    }
    if (
      error.code === 'SOCIAL_MODERATION_RESTRICTION_NOT_FOUND' ||
      error.code === 'SOCIAL_MODERATION_RESTRICTION_TARGET_NOT_FOUND'
    ) {
      throw new AppError(404, error.code, 'Moderation target was not found');
    }
    throw new AppError(
      409,
      error.code,
      'Moderation restriction state changed or is invalid',
    );
  }
  throw error;
};

const toSafeReport = (report: {
  id: string;
  targetType: string;
  reason: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}) => ({
  id: report.id,
  targetType: report.targetType,
  reason: report.reason,
  status: report.status,
  createdAt: report.createdAt,
  updatedAt: report.updatedAt,
});

export const registerAdminModerationWriteRoutes = (
  app: FastifyInstance,
): void => {
  app.get(
    '/v1/admin/social/reports',
    { preHandler: requireAdminPermission('admin.moderation.write') },
    async (request) => {
      const query = adminWriteSocialReportsQuerySchema.parse(request.query);
      try {
        const reports = await createSocialModerationService(
          getDb(request.server),
        ).listReports(query.status, query.limit);
        return {
          schemaVersion: 1 as const,
          generatedAt: new Date().toISOString(),
          status: query.status,
          reports: reports.map(toSafeReport),
        };
      } catch (error) {
        return rethrowModerationError(error);
      }
    },
  );

  app.post(
    '/v1/admin/social/reports/:reportId/transition',
    { preHandler: requireAdminPermission('admin.moderation.write') },
    async (request) => {
      const { reportId } = adminWriteSocialReportParamsSchema.parse(
        request.params,
      );
      const body = adminWriteSocialTransitionSchema.parse(request.body);
      const actor = getAdminPrincipal(request);
      const service = createSocialModerationService(getDb(request.server), {
        onTransition: async (event) =>
          recordAdminAuditEvent(event.db, {
            actor,
            action: `moderation.report.${event.action}`,
            targetType: 'social_report',
            targetId: event.reportId,
            requestId: request.id,
            metadata: {
              fromStatus: event.fromStatus,
              toStatus: event.toStatus,
              reasonCode: event.reasonCode,
            },
          }),
      });

      try {
        const report = await service.transitionReport({
          reportId,
          toStatus: body.toStatus,
          operatorId: actor.userId,
          reasonCode: body.reasonCode,
        });
        return { schemaVersion: 1 as const, report: toSafeReport(report) };
      } catch (error) {
        return rethrowModerationError(error);
      }
    },
  );

  app.post(
    '/v1/admin/social/reports/:reportId/restriction',
    { preHandler: requireAdminPermission('admin.moderation.write') },
    async (request) => {
      const { reportId } = adminWriteSocialReportParamsSchema.parse(
        request.params,
      );
      const body = adminWriteSocialRestrictionSchema.parse(request.body);
      const actor = getAdminPrincipal(request);
      const service = createSocialModerationRestrictionService(
        getDb(request.server),
        {
          onApply: async (event) =>
            recordAdminAuditEvent(event.db, {
              actor,
              action: `moderation.restriction.${event.action}`,
              targetType: 'social_report',
              targetId: event.reportId,
              requestId: request.id,
              metadata: {
                reasonCode: event.reason,
                targetType: event.targetType,
                duplicate: event.duplicate,
              },
            }),
        },
      );

      try {
        const restriction = await service.apply({
          reportId,
          operatorId: actor.userId,
          ...body,
        });
        return { schemaVersion: 1 as const, restriction };
      } catch (error) {
        return rethrowRestrictionError(error);
      }
    },
  );
};
