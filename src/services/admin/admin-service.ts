import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import {
  getAdminCatalogOperationsSnapshot,
  listAdminCatalogItems,
  type AdminCatalogBrowseKind,
  type AdminCatalogBrowsePage,
  type AdminCatalogBrowseSort,
  type AdminCatalogOperationsSnapshot,
} from '../../repositories/admin-catalog.js';
import {
  getAdminDeliverySyncOperationsSnapshot,
  type AdminDeliverySyncOperationsSnapshot,
} from '../../repositories/admin-delivery-sync.js';
import {
  getAdminKnowledgeOperationsSnapshot,
  type AdminKnowledgeOperationsSnapshot,
} from '../../repositories/admin-knowledge.js';
import {
  getAdminNotificationOperationsSnapshot,
  type AdminNotificationOperationsSnapshot,
} from '../../repositories/admin-notifications.js';
import {
  getAdminAiOperationsSnapshot,
  getAdminContentUsageSnapshot,
  getAdminLabsOperationsSnapshot,
  type AdminAiOperationsSnapshot,
  type AdminContentUsageSnapshot,
  type AdminLabsOperationsSnapshot,
} from '../../repositories/admin-operations.js';
import {
  getAdminPrivacyOperationsSnapshot,
  type AdminPrivacyOperationsSnapshot,
} from '../../repositories/admin-privacy.js';
import {
  getAdminProductAnalyticsSnapshot,
  type AdminProductAnalyticsSnapshot,
} from '../../repositories/admin-product-analytics.js';
import {
  getAdminSecurityOperationsSnapshot,
  type AdminSecurityOperationsSnapshot,
} from '../../repositories/admin-security.js';
import {
  getAdminSocialMediaGovernanceSnapshot,
  type AdminSocialMediaGovernanceSnapshot,
} from '../../repositories/admin-social-media-governance.js';
import {
  getAdminSocialOperationsSnapshot,
  type AdminSocialOperationsSnapshot,
} from '../../repositories/admin-social.js';
import {
  getAdminActivityTrend,
  type AdminActivityTrendDay,
} from '../../repositories/admin-trends.js';
import {
  listAdminUsersFiltered,
  type AdminUsersActivity,
} from '../../repositories/admin-user-directory.js';
import {
  getAdminUserSupportSnapshot,
  type AdminUserSupportSnapshot,
} from '../../repositories/admin-user-support.js';
import {
  getAdminDashboardSnapshot,
  getAdminUserDetail,
  type AdminDashboardSnapshot,
  type AdminUserDetail,
  type AdminUserPage,
  type AdminUsersSort,
} from '../../repositories/admin.js';

export type AdminDashboardResponse = AdminDashboardSnapshot & {
  generatedAt: string;
  activityTrend: AdminActivityTrendDay[];
  security: AdminSecurityOperationsSnapshot;
  schemaVersion: 5;
};

export type AdminUsersResponse = AdminUserPage & {
  limit: number;
  offset: number;
  query: string | null;
  activity: AdminUsersActivity;
  schemaVersion: 3;
};

export type AdminUserDetailResponse = AdminUserDetail &
  AdminUserSupportSnapshot & {
    generatedAt: string;
    schemaVersion: 3;
  };

export type AdminAiOperationsResponse = AdminAiOperationsSnapshot & {
  generatedAt: string;
  schemaVersion: 2;
};

export type AdminLabsOperationsResponse = AdminLabsOperationsSnapshot & {
  generatedAt: string;
  schemaVersion: 2;
};

export type AdminCatalogBrowseResponse = AdminCatalogBrowsePage & {
  kind: AdminCatalogBrowseKind;
  limit: number;
  offset: number;
  query: string | null;
  sort: AdminCatalogBrowseSort;
};

export type AdminContentUsageResponse = AdminContentUsageSnapshot & {
  catalogs: AdminCatalogOperationsSnapshot;
  catalogBrowser: AdminCatalogBrowseResponse;
  generatedAt: string;
  schemaVersion: 3;
};

export type AdminKnowledgeOperationsResponse =
  AdminKnowledgeOperationsSnapshot & {
    generatedAt: string;
    schemaVersion: 2;
  };

export type AdminPrivacyOperationsResponse = AdminPrivacyOperationsSnapshot & {
  generatedAt: string;
  schemaVersion: 1;
};

export type AdminProductAnalyticsResponse = AdminProductAnalyticsSnapshot & {
  generatedAt: string;
  schemaVersion: 1;
};

export type AdminSocialOperationsResponse = AdminSocialOperationsSnapshot & {
  governance: AdminSocialMediaGovernanceSnapshot;
  generatedAt: string;
  schemaVersion: 2;
};

export type AdminDeliverySyncOperationsResponse =
  AdminDeliverySyncOperationsSnapshot & {
    notifications: AdminNotificationOperationsSnapshot;
    generatedAt: string;
    schemaVersion: 2;
  };

export class AdminService {
  constructor(private readonly db: Database) {}

  async getDashboard(now = new Date()): Promise<AdminDashboardResponse> {
    const [snapshot, activityTrend, security] = await Promise.all([
      getAdminDashboardSnapshot(this.db, now),
      getAdminActivityTrend(this.db, now),
      getAdminSecurityOperationsSnapshot(this.db, now),
    ]);
    return {
      schemaVersion: 5,
      generatedAt: now.toISOString(),
      activityTrend,
      security,
      ...snapshot,
    };
  }

  async listUsers(input: {
    limit: number;
    offset: number;
    query?: string;
    sort?: AdminUsersSort;
    activity?: AdminUsersActivity;
  }): Promise<AdminUsersResponse> {
    const activity = input.activity ?? 'all';
    const page = await listAdminUsersFiltered(this.db, { ...input, activity });
    return {
      schemaVersion: 3,
      limit: input.limit,
      offset: input.offset,
      query: input.query?.trim() || null,
      activity,
      ...page,
    };
  }

  async getUser(
    userId: string,
    now = new Date(),
  ): Promise<AdminUserDetailResponse> {
    const user = await getAdminUserDetail(this.db, userId, now);
    if (!user) {
      throw new AppError(
        404,
        'ADMIN_USER_NOT_FOUND',
        'Admin user lookup did not match an account',
      );
    }
    const support = await getAdminUserSupportSnapshot(this.db, userId);
    return {
      schemaVersion: 3,
      generatedAt: now.toISOString(),
      ...user,
      ...support,
    };
  }

  async getAiOperations(now = new Date()): Promise<AdminAiOperationsResponse> {
    const snapshot = await getAdminAiOperationsSnapshot(this.db, now);
    return {
      schemaVersion: 2,
      generatedAt: now.toISOString(),
      ...snapshot,
    };
  }

  async getLabsOperations(
    now = new Date(),
  ): Promise<AdminLabsOperationsResponse> {
    const snapshot = await getAdminLabsOperationsSnapshot(this.db, now);
    return {
      schemaVersion: 2,
      generatedAt: now.toISOString(),
      ...snapshot,
    };
  }

  async getContentUsage(
    input: {
      catalogKind: AdminCatalogBrowseKind;
      catalogLimit: number;
      catalogOffset: number;
      catalogQuery?: string;
      catalogSort: AdminCatalogBrowseSort;
    },
    now = new Date(),
  ): Promise<AdminContentUsageResponse> {
    const [snapshot, catalogs, catalogPage] = await Promise.all([
      getAdminContentUsageSnapshot(this.db),
      getAdminCatalogOperationsSnapshot(this.db, now),
      listAdminCatalogItems(this.db, {
        kind: input.catalogKind,
        limit: input.catalogLimit,
        offset: input.catalogOffset,
        sort: input.catalogSort,
        ...(input.catalogQuery === undefined
          ? {}
          : { query: input.catalogQuery }),
      }),
    ]);
    return {
      schemaVersion: 3,
      generatedAt: now.toISOString(),
      ...snapshot,
      catalogs,
      catalogBrowser: {
        kind: input.catalogKind,
        limit: input.catalogLimit,
        offset: input.catalogOffset,
        query: input.catalogQuery?.trim() || null,
        sort: input.catalogSort,
        ...catalogPage,
      },
    };
  }

  async getProductAnalytics(
    now = new Date(),
  ): Promise<AdminProductAnalyticsResponse> {
    const snapshot = await getAdminProductAnalyticsSnapshot(this.db, now);
    return {
      schemaVersion: 1,
      generatedAt: now.toISOString(),
      ...snapshot,
    };
  }

  async getKnowledgeOperations(
    now = new Date(),
  ): Promise<AdminKnowledgeOperationsResponse> {
    const snapshot = await getAdminKnowledgeOperationsSnapshot(this.db, now);
    return {
      schemaVersion: 2,
      generatedAt: now.toISOString(),
      ...snapshot,
    };
  }

  async getPrivacyOperations(
    now = new Date(),
  ): Promise<AdminPrivacyOperationsResponse> {
    const snapshot = await getAdminPrivacyOperationsSnapshot(this.db, now);
    return {
      schemaVersion: 1,
      generatedAt: now.toISOString(),
      ...snapshot,
    };
  }

  async getSocialOperations(
    now = new Date(),
  ): Promise<AdminSocialOperationsResponse> {
    const [snapshot, governance] = await Promise.all([
      getAdminSocialOperationsSnapshot(this.db, now),
      getAdminSocialMediaGovernanceSnapshot(this.db, now),
    ]);
    return {
      schemaVersion: 2,
      generatedAt: now.toISOString(),
      ...snapshot,
      governance,
    };
  }

  async getDeliverySyncOperations(
    now = new Date(),
  ): Promise<AdminDeliverySyncOperationsResponse> {
    const [snapshot, notifications] = await Promise.all([
      getAdminDeliverySyncOperationsSnapshot(this.db, now),
      getAdminNotificationOperationsSnapshot(this.db, now),
    ]);
    return {
      schemaVersion: 2,
      generatedAt: now.toISOString(),
      ...snapshot,
      notifications,
    };
  }
}
