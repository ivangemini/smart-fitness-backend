export const DEFAULT_PUSH_REGISTRATION_LEASE_MS = 7 * 24 * 60 * 60 * 1000;

export function isPushRegistrationLeaseActive(
  updatedAt: Date,
  now: Date,
  leaseMs = DEFAULT_PUSH_REGISTRATION_LEASE_MS,
): boolean {
  if (!Number.isFinite(leaseMs) || leaseMs <= 0) {
    throw new Error('invalid_push_registration_lease');
  }

  const updatedAtMs = updatedAt.getTime();
  const nowMs = now.getTime();
  if (!Number.isFinite(updatedAtMs) || !Number.isFinite(nowMs)) {
    throw new Error('invalid_push_registration_lease_time');
  }

  return updatedAtMs >= nowMs - leaseMs;
}
