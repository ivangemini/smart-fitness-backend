export const SOCIAL_MEDIA_REJECTED_EVIDENCE_RETENTION_MS =
  14 * 24 * 60 * 60 * 1000;

export const getSocialMediaRejectedRetentionUntil = (now: Date): Date =>
  new Date(now.getTime() + SOCIAL_MEDIA_REJECTED_EVIDENCE_RETENTION_MS);
