export type AdminDashboard = {
  schemaVersion: 2;
  generatedAt: string;
  totalUsers: number;
  newUsersLast7Days: number;
  newUsersLast30Days: number;
  activeUsers: number;
  completedWorkoutsLast7Days: number;
  foodEntriesLast7Days: number;
  coachRunsLast7Days: number;
  labDocumentsLast7Days: number;
  socialPostsLast7Days: number;
};

export type AdminUserSummary = {
  id: string;
  email: string;
  displayName: string | null;
  createdAt: string;
  updatedAt: string;
  activeSessions: number;
  lastSessionAt: string | null;
  completedWorkouts: number;
  lastWorkoutAt: string | null;
};

export type AdminUsersPage = {
  schemaVersion: 2;
  total: number;
  limit: number;
  offset: number;
  query: string | null;
  users: AdminUserSummary[];
};
