import { eq } from 'drizzle-orm';

import type { RepositoryDb } from '../../db/repository.js';
import { AppError } from '../../lib/errors.js';
import { adminAccountControls } from '../../schema/admin-control-plane.js';

export const isAccountSuspended = async (
  db: RepositoryDb,
  userId: string,
): Promise<boolean> => {
  const [control] = await db
    .select({ suspendedAt: adminAccountControls.suspendedAt })
    .from(adminAccountControls)
    .where(eq(adminAccountControls.userId, userId))
    .limit(1);
  return control?.suspendedAt != null;
};

export const requireAccountActive = async (
  db: RepositoryDb,
  userId: string,
): Promise<void> => {
  if (await isAccountSuspended(db, userId)) {
    throw new AppError(403, 'AUTH_ACCOUNT_SUSPENDED', 'Account is suspended');
  }
};
