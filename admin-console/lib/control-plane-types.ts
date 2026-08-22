export type AdminRole = 'owner' | 'admin' | 'moderator' | 'support' | 'editor';

export type AdminPermission =
  | 'admin.read'
  | 'admin.users.suspend'
  | 'admin.sessions.revoke'
  | 'admin.moderation.write'
  | 'admin.delivery.write'
  | 'admin.sync.write'
  | 'admin.privacy.write'
  | 'admin.knowledge.write'
  | 'admin.feature_flags.write'
  | 'admin.rbac.manage'
  | 'admin.audit.read';

export type AdminSessionResponse = {
  schemaVersion: 2;
  admin: {
    id: string;
    email: string;
    displayName: string | null;
    role: AdminRole;
    permissions: AdminPermission[];
    source: 'bootstrap' | 'persisted';
  };
};

export type AdminAccountControl = {
  schemaVersion: 1;
  userId: string;
  suspended: boolean;
  suspendedAt: string | null;
  suspensionReasonCode: string | null;
  updatedAt: string | null;
};

export type AdminRoleAssignment = {
  userId: string;
  role: AdminRole;
  active: boolean;
  grantedByUserId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminRolesResponse = {
  schemaVersion: 1;
  generatedAt: string;
  roles: AdminRoleAssignment[];
};

export type AdminAuditEvent = {
  id: string;
  actorUserId: string | null;
  actorRole: AdminRole;
  action: string;
  targetType: string;
  targetId: string | null;
  outcome: 'succeeded' | 'rejected' | 'failed';
  requestId: string;
  metadata: Record<string, string | number | boolean | null>;
  createdAt: string;
};

export type AdminAuditResponse = {
  schemaVersion: 1;
  generatedAt: string;
  limit: number;
  offset: number;
  events: AdminAuditEvent[];
};

export type AdminFeatureFlag = {
  key: string;
  enabled: boolean;
  description: string | null;
  updatedByUserId: string | null;
  updatedAt: string;
};

export type AdminFeatureFlagsResponse = {
  schemaVersion: 1;
  generatedAt: string;
  flags: AdminFeatureFlag[];
};
