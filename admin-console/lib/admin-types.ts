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

export type AdminUserSession = {
  id: string;
  deviceId: string;
  deviceName: string | null;
  platform: string | null;
  appVersion: string | null;
  deviceLastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  revokedAt: string | null;
  status: 'active' | 'expired' | 'revoked';
};

export type AdminUserDetail = {
  schemaVersion: 1;
  generatedAt: string;
  id: string;
  email: string;
  displayName: string | null;
  createdAt: string;
  updatedAt: string;
  activeSessions: number;
  completedWorkouts: number;
  foodEntries: number;
  coachRuns: number;
  sessions: AdminUserSession[];
};