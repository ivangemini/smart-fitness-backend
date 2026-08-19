import type { Database } from '../../db/client.js';
import {
  getAdminDashboardSnapshot,
  listAdminUsers,
  type AdminDashboardSnapshot,
  type AdminUserPage,
} from '../../repositories/admin.js';

export type AdminDashboardResponse = AdminDashboardSnapshot & {
  generatedAt: string;
  schemaVersion: 1;
};

export type AdminUsersResponse = AdminUserPage & {
  limit: number;
  offset: number;
  schemaVersion: 1;
};

export class AdminService {
  constructor(private readonly db: Database) {}

  async getDashboard(now = new Date()): Promise<AdminDashboardResponse> {
    const snapshot = await getAdminDashboardSnapshot(this.db, now);
    return {
      schemaVersion: 1,
      generatedAt: now.toISOString(),
      ...snapshot,
    };
  }

  async listUsers(input: {
    limit: number;
    offset: number;
  }): Promise<AdminUsersResponse> {
    const page = await listAdminUsers(this.db, input);
    return {
      schemaVersion: 1,
      limit: input.limit,
      offset: input.offset,
      ...page,
    };
  }
}
