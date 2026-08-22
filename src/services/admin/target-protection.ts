import { eq } from 'drizzle-orm';

import type { RepositoryDb } from '../../db/repository.js';
import { AppError } from '../../lib/errors.js';
import { adminRoleAssignments } from '../../schema/admin-control-plane.js';
import {
  isBootstrapAdminEmail,
  type AdminPrincipal,
} from './access-control.js';

export const canControlPrivilegedAdminTarget = (
  actor: Pick<AdminPrincipal, 'role'>,
  targetHasAdminAuthority: boolean,
): boolean => !targetHasAdminAuthority || actor.role === 'owner';

export const assertAdminTargetControlAllowed = async (
  db: RepositoryDb,
  input: {
    actor: AdminPrincipal;
    targetUserId: string;
    targetEmail: string;
    bootstrapEmails: readonly string[];
  },
): Promise<void> => {
  const [assignment] = await db
    .select({ active: adminRoleAssignments.active })
    .from(adminRoleAssignments)
    .where(eq(adminRoleAssignments.userId, input.targetUserId))
    .limit(1);

  const targetHasAdminAuthority =
    isBootstrapAdminEmail(input.targetEmail, input.bootstrapEmails) ||
    assignment?.active === true;

  if (!canControlPrivilegedAdminTarget(input.actor, targetHasAdminAuthority)) {
    throw new AppError(
      403,
      'ADMIN_PRIVILEGED_TARGET_FORBIDDEN',
      'Only an owner can suspend or revoke sessions for another administrator',
    );
  }
};
