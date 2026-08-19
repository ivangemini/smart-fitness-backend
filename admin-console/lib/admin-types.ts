export type AdminActivityTrendDay = {
  date: string;
  newUsers: number;
  completedWorkouts: number;
  foodEntries: number;
  coachRuns: number;
  labDocuments: number;
  socialPosts: number;
};

export type AdminDashboard = {
  schemaVersion: 4;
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
  totalDevices: number;
  devicesSeenLast7Days: number;
  uniqueDeviceUsersLast7Days: number;
  activeSessions: number;
  sessionsCreatedLast7Days: number;
  revokedSessionsLast7Days: number;
  devicePlatformCounts: AdminCountByKey[];
  activityTrend: AdminActivityTrendDay[];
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

export type AdminCountByKey = {
  key: string;
  count: number;
};

export type AdminAiOperations = {
  schemaVersion: 1;
  generatedAt: string;
  totalRunsLast7Days: number;
  uniqueUsersLast7Days: number;
  latestRunAt: string | null;
  averageCompletedDurationMs: number;
  statusCounts: AdminCountByKey[];
  domainCounts: AdminCountByKey[];
  requestTypeCounts: AdminCountByKey[];
  failureCodeCounts: AdminCountByKey[];
};

export type AdminLabsOperations = {
  schemaVersion: 1;
  generatedAt: string;
  totalDocuments: number;
  documentsLast7Days: number;
  latestDocumentAt: string | null;
  documentStatusCounts: AdminCountByKey[];
  processingJobStatusCounts: AdminCountByKey[];
};

export type AdminContentUsage = {
  schemaVersion: 1;
  generatedAt: string;
  customExercises: {
    total: number;
    uniqueUsers: number;
  };
  trainingPrograms: {
    total: number;
    active: number;
    uniqueUsers: number;
  };
  mealTemplates: {
    total: number;
    uniqueUsers: number;
  };
  nutritionLibraryItems: {
    total: number;
    uniqueUsers: number;
    kindCounts: AdminCountByKey[];
  };
};
