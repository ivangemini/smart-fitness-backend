import type { Database } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import {
  getAdminDashboardSnapshot,
  getAdminUserDetail,
  listAdminUsers,
  type AdminDashboardSnapshot,
  type AdminUserDetail,
  type AdminUserPage,
} from '../../repositories/admin.js';

export type AdminDashboardResponse = AdminDashboardSnapshot & {
  generatedAt: string;
  schemaVersion: 2;
};

export type AdminUsersResponse = AdminUserPage & {
  limit: number;
  offset: number;
  query: string | null;
  schemaVersion: 2;
};

export type AdminUserDetailResponse = AdminUserDetail & {
  generatedAt: string;
  schemaVersion: 1;
};

export class AdminService {
  constructor(private readonly db: Database) {}

  async getDashboard(now = new Date()): Promise<AdminDashboardResponse> {
    const snapshot = await getAdminDashboardSnapshot(this.db, now);
    return {
      schemaVersion: 2,
      generatedAt: now.toISOString(),
      ...snapshot,
    };
  }

  async listUsers(input: {
    limit: number;
    offset: number;
    query?: string;
  }): Promise<AdminUsersResponse> {
    const page = await listAdminUsers(this.db, input);
    return {
      schemaVersion: 2,
      limit: input.limit,
      offset: input.offset,
      query: input.query?.trim() || null,
      ...page,
    };
  }

  async getUser(userId: string, now = new Date()): Promise<AdminUserDetailResponse> {
    const user = await getAdminUserDetail(this.db, userId, now);
    if (!user) {
      throw new AppError(404, 'ADMIN_USER_NOT_FOUND', 'Admin user lookup did not match an account');
    }
    return {
      schemaVersion: 1,
      generatedAt: now.toISOString(),
      ...user,
    };
  }
}