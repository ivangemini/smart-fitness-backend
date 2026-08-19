export type AdminDashboard = {
  schemaVersion: 1;
  generatedAt: string;
  totalUsers: number;
  newUsersLast7Days: number;
  activeUsers: number;
  completedWorkoutsLast7Days: number;
};

export type AdminUserSummary = {
  id: string;
  email: string;
  displayName: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminUsersPage = {
  schemaVersion: 1;
  total: number;
  limit: number;
  offset: number;
  users: AdminUserSummary[];
};
