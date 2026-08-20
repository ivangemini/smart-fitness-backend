export type AdminActivityTrendDay = {
  date: string;
  newUsers: number;
  completedWorkouts: number;
  foodEntries: number;
  coachRuns: number;
  labDocuments: number;
  socialPosts: number;
};

export type AdminCountByKey = {
  key: string;
  count: number;
};

export type AdminSecurityOperations = {
  sessions: {
    expiredUnrevoked: number;
  };
  devices: {
    stale30Days: number;
  };
  passwordResets: {
    createdLast7Days: number;
    active: number;
    activeUniqueUsers: number;
    consumedLast7Days: number;
    expiredUnused: number;
    latestCreatedAt: string | null;
  };
};

export type AdminDashboard = {
  schemaVersion: 5;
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
  security: AdminSecurityOperations;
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

export type AdminUsersActivity =
  | 'all'
  | 'active_session'
  | 'has_workouts'
  | 'no_workouts'
  | 'has_coach'
  | 'has_labs'
  | 'has_social'
  | 'has_learning';

export type AdminUsersPage = {
  schemaVersion: 4;
  total: number;
  limit: number;
  offset: number;
  query: string | null;
  activity: AdminUsersActivity;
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
  schemaVersion: 3;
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
  labDocuments: number;
  socialPosts: number;
  customExercises: number;
  trainingPrograms: number;
  mealTemplates: number;
  nutritionLibraryItems: number;
  knowledgeReadVersions: number;
  knowledgeUnderstoodVersions: number;
  sessions: AdminUserSession[];
};

export type AdminCatalogOperations = {
  exercises: {
    total: number;
    custom: number;
    withCategory: number;
    withMuscleGroup: number;
    withInstructions: number;
  };
  foods: {
    total: number;
    withBarcode: number;
    branded: number;
  };
  foodCache: {
    total: number;
    verified: number;
    stale30Days: number;
    latestUpdatedAt: string | null;
    providerCounts: AdminCountByKey[];
    confidenceCounts: AdminCountByKey[];
  };
};

export type AdminCatalogBrowseKind = 'exercise' | 'food';
export type AdminCatalogBrowseSort =
  | 'name_asc'
  | 'name_desc'
  | 'updated_desc';

export type AdminExerciseCatalogBrowseItem = {
  kind: 'exercise';
  id: string;
  name: string;
  category: string | null;
  muscleGroup: string | null;
  equipment: string | null;
  movementPattern: string | null;
  difficulty: string | null;
  exerciseType: string | null;
  isCustom: boolean;
  updatedAt: string;
};

export type AdminFoodCatalogBrowseItem = {
  kind: 'food';
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  servingSize: number;
  servingUnit: string;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams: number | null;
  updatedAt: string;
};

export type AdminCatalogBrowseItem =
  | AdminExerciseCatalogBrowseItem
  | AdminFoodCatalogBrowseItem;

export type AdminCatalogBrowser = {
  kind: AdminCatalogBrowseKind;
  total: number;
  limit: number;
  offset: number;
  query: string | null;
  sort: AdminCatalogBrowseSort;
  items: AdminCatalogBrowseItem[];
};

export type AdminAiOperations = {
  schemaVersion: 2;
  generatedAt: string;
  totalRunsLast7Days: number;
  uniqueUsersLast7Days: number;
  latestRunAt: string | null;
  averageCompletedDurationMs: number;
  statusCounts: AdminCountByKey[];
  domainCounts: AdminCountByKey[];
  requestTypeCounts: AdminCountByKey[];
  failureCodeCounts: AdminCountByKey[];
  agents: {
    totalRunsLast7Days: number;
    uniqueUsersLast7Days: number;
    latestRunAt: string | null;
    withPolicyVersionLast7Days: number;
    statusCountsLast7Days: AdminCountByKey[];
    agentNameCountsLast7Days: AdminCountByKey[];
  };
};

export type AdminLabsOperations = {
  schemaVersion: 2;
  generatedAt: string;
  totalDocuments: number;
  documentsLast7Days: number;
  latestDocumentAt: string | null;
  documentStatusCounts: AdminCountByKey[];
  processingJobStatusCounts: AdminCountByKey[];
  processingJobKindCounts: AdminCountByKey[];
  drafts: {
    total: number;
    reviewStateCounts: AdminCountByKey[];
  };
  confirmedResults: number;
  interpretation: {
    totalRunsLast7Days: number;
    latestRunAt: string | null;
    averageSucceededLatencyMs: number;
    statusCountsLast7Days: AdminCountByKey[];
    failureCodeCountsLast7Days: AdminCountByKey[];
  };
};

export type AdminContentUsage = {
  schemaVersion: 3;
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
  catalogs: AdminCatalogOperations;
  catalogBrowser: AdminCatalogBrowser;
};

export type AdminProductDomainAnalytics = {
  eventsLast7Days: number;
  eventsLast30Days: number;
  uniqueUsersLast30Days: number;
  newUserActivationLast30Days: number;
  latestActivityAt: string | null;
};

export type AdminProductAnalytics = {
  schemaVersion: 2;
  generatedAt: string;
  newUsersLast30Days: number;
  workouts: AdminProductDomainAnalytics;
  nutrition: AdminProductDomainAnalytics;
  coach: AdminProductDomainAnalytics;
  labs: AdminProductDomainAnalytics;
  social: AdminProductDomainAnalytics;
  knowledge: AdminProductDomainAnalytics;
};

export type AdminKnowledgeOperations = {
  schemaVersion: 2;
  generatedAt: string;
  concepts: {
    total: number;
    categoryCounts: AdminCountByKey[];
  };
  articles: {
    total: number;
    categoryCounts: AdminCountByKey[];
    formatCounts: AdminCountByKey[];
    riskTierCounts: AdminCountByKey[];
  };
  versions: {
    total: number;
    published: number;
    approvedUnpublished: number;
    latestCreatedAt: string | null;
    localeCounts: AdminCountByKey[];
    reviewStateCounts: AdminCountByKey[];
    tier3PublishedWithoutHumanReview: number;
  };
  sources: {
    total: number;
    allowlisted: number;
    sourceTypeCounts: AdminCountByKey[];
  };
  claims: {
    total: number;
    reviewStateCounts: AdminCountByKey[];
    evidenceStrengthCounts: AdminCountByKey[];
  };
  quizItems: {
    total: number;
    reviewStateCounts: AdminCountByKey[];
    questionTypeCounts: AdminCountByKey[];
  };
  learning: {
    totalStates: number;
    uniqueLearners: number;
    readsLast7Days: number;
    understoodTotal: number;
    understoodLast7Days: number;
    latestActivityAt: string | null;
  };
};

export type AdminPrivacyOperations = {
  schemaVersion: 1;
  generatedAt: string;
  exportRequests: {
    total: number;
    last7Days: number;
    latestCreatedAt: string | null;
  };
  exportArtifacts: {
    total: number;
    stateCounts: AdminCountByKey[];
    failureCodeCounts: AdminCountByKey[];
  };
  activeDownloadGrants: number;
  cleanup: {
    statusCounts: AdminCountByKey[];
    overdue: number;
  };
  deletionReceipts: {
    total: number;
    createdLast7Days: number;
    completedLast7Days: number;
    latestCreatedAt: string | null;
    statusCounts: AdminCountByKey[];
    blockerCodeCounts: AdminCountByKey[];
  };
};

export type AdminSocialMediaGovernance = {
  assets: {
    total: number;
    createdLast7Days: number;
    reviewRequired: number;
    failed: number;
    staleProcessingLeases: number;
    stateCounts: AdminCountByKey[];
  };
  appeals: {
    total: number;
    pending: number;
    createdLast7Days: number;
    statusCounts: AdminCountByKey[];
    reasonCounts: AdminCountByKey[];
  };
  manualReview: {
    actionsLast7Days: number;
    evidenceExportsLast7Days: number;
    actionCountsLast7Days: AdminCountByKey[];
  };
  cleanup: {
    dueNow: number;
    staleClaims: number;
    statusCounts: AdminCountByKey[];
    targetCounts: AdminCountByKey[];
    eventTypeCountsLast7Days: AdminCountByKey[];
  };
  legalHolds: {
    active: number;
    expiringNext7Days: number;
  };
};

export type AdminSocialOperations = {
  schemaVersion: 2;
  generatedAt: string;
  reports: {
    total: number;
    last7Days: number;
    latestCreatedAt: string | null;
    statusCounts: AdminCountByKey[];
    reasonCounts: AdminCountByKey[];
    targetTypeCounts: AdminCountByKey[];
  };
  moderationActions: {
    total: number;
    last7Days: number;
    actionCounts: AdminCountByKey[];
  };
  restrictions: {
    active: number;
    activeTargetTypeCounts: AdminCountByKey[];
  };
  automatedModeration: {
    totalRunsLast7Days: number;
    uniqueUsersLast7Days: number;
    averageLatencyMs: number;
    decisionCounts: AdminCountByKey[];
    terminalStateCounts: AdminCountByKey[];
    surfaceCounts: AdminCountByKey[];
    failureCodeCounts: AdminCountByKey[];
  };
  governance: AdminSocialMediaGovernance;
};

export type AdminNotificationOperations = {
  total: number;
  createdLast7Days: number;
  uniqueRecipientsLast7Days: number;
  readLast7Days: number;
  unread: number;
  latestCreatedAt: string | null;
  typeCountsLast7Days: AdminCountByKey[];
  unreadTypeCounts: AdminCountByKey[];
};

export type AdminDeliverySyncOperations = {
  schemaVersion: 2;
  generatedAt: string;
  pushRegistrations: {
    active: number;
    uniqueUsers: number;
    platformCounts: AdminCountByKey[];
    providerCounts: AdminCountByKey[];
  };
  pushOutbox: {
    createdLast7Days: number;
    deliveredLast7Days: number;
    terminalLast7Days: number;
    dueNow: number;
    staleClaims: number;
    statusCounts: AdminCountByKey[];
    failureCodeCountsLast7Days: AdminCountByKey[];
  };
  syncOperations: {
    totalLast7Days: number;
    appliedLast7Days: number;
    withErrorLast7Days: number;
    statusCountsLast7Days: AdminCountByKey[];
  };
  conflicts: {
    unresolved: number;
    detectedLast7Days: number;
    resolvedLast7Days: number;
    statusCounts: AdminCountByKey[];
    typeCountsLast7Days: AdminCountByKey[];
  };
  notifications: AdminNotificationOperations;
};
