import type {
  SocialMediaState,
  SocialMediaStateReasonCode,
} from './contracts.js';

const TRANSITIONS: Readonly<
  Record<SocialMediaState, readonly SocialMediaState[]>
> = {
  upload_pending: ['quarantined', 'failed', 'deleted'],
  quarantined: ['processing', 'failed', 'deleted'],
  processing: [
    'quarantined',
    'review_required',
    'approved',
    'rejected',
    'failed',
    'deleted',
  ],
  review_required: ['quarantined', 'approved', 'rejected', 'deleted'],
  approved: ['deleted'],
  rejected: ['deleted'],
  failed: ['upload_pending', 'deleted'],
  deleted: [],
};

const REASON_REQUIRED_STATES = new Set<SocialMediaState>([
  'review_required',
  'rejected',
  'failed',
  'deleted',
]);

export class SocialMediaStateTransitionError extends Error {
  constructor(
    readonly from: SocialMediaState,
    readonly to: SocialMediaState,
    message: string,
  ) {
    super(message);
    this.name = 'SocialMediaStateTransitionError';
  }
}

export type SocialMediaTransitionInput = {
  from: SocialMediaState;
  to: SocialMediaState;
  reasonCode: SocialMediaStateReasonCode | null;
  hasProcessingToken: boolean;
  hasPublicDescriptor: boolean;
};

export const canTransitionSocialMediaState = (
  from: SocialMediaState,
  to: SocialMediaState,
): boolean => TRANSITIONS[from].includes(to);

export const assertSocialMediaStateTransition = (
  input: SocialMediaTransitionInput,
): void => {
  if (!canTransitionSocialMediaState(input.from, input.to)) {
    throw new SocialMediaStateTransitionError(
      input.from,
      input.to,
      `Unsupported Social media transition: ${input.from} -> ${input.to}`,
    );
  }
  if (input.from === 'processing' && !input.hasProcessingToken) {
    throw new SocialMediaStateTransitionError(
      input.from,
      input.to,
      'A processing token is required to complete or recover processing',
    );
  }
  if (input.to === 'processing' && input.hasProcessingToken) {
    throw new SocialMediaStateTransitionError(
      input.from,
      input.to,
      'The new processing token must be created by the transition owner',
    );
  }
  if (REASON_REQUIRED_STATES.has(input.to) && input.reasonCode === null) {
    throw new SocialMediaStateTransitionError(
      input.from,
      input.to,
      `A bounded reason code is required for state ${input.to}`,
    );
  }
  const recoveryReasonAllowed =
    input.to === 'quarantined' &&
    input.from === 'processing' &&
    (input.reasonCode === 'worker_lease_expired' ||
      input.reasonCode === 'delivery_generation_failed');
  if (
    !REASON_REQUIRED_STATES.has(input.to) &&
    input.reasonCode !== null &&
    !recoveryReasonAllowed
  ) {
    throw new SocialMediaStateTransitionError(
      input.from,
      input.to,
      `State ${input.to} does not accept this reason code`,
    );
  }
  if (input.to === 'approved' && !input.hasPublicDescriptor) {
    throw new SocialMediaStateTransitionError(
      input.from,
      input.to,
      'Approved media requires a strict public descriptor',
    );
  }
  if (input.to !== 'approved' && input.hasPublicDescriptor) {
    throw new SocialMediaStateTransitionError(
      input.from,
      input.to,
      'Only approved media may expose a public descriptor',
    );
  }
};

export const getSocialMediaTransitionTimestampField = (
  state: SocialMediaState,
):
  | 'quarantinedAt'
  | 'processingStartedAt'
  | 'reviewRequiredAt'
  | 'approvedAt'
  | 'rejectedAt'
  | 'failedAt'
  | 'deletedAt'
  | null => {
  switch (state) {
    case 'quarantined':
      return 'quarantinedAt';
    case 'processing':
      return 'processingStartedAt';
    case 'review_required':
      return 'reviewRequiredAt';
    case 'approved':
      return 'approvedAt';
    case 'rejected':
      return 'rejectedAt';
    case 'failed':
      return 'failedAt';
    case 'deleted':
      return 'deletedAt';
    case 'upload_pending':
      return null;
  }
};
