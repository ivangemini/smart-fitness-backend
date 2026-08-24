import type { DataAccessExportTrainerCollaborationRecords } from '../repositories/data-access-export-trainer-collaboration-repository.js';
import { TRAINER_READ_SCOPES } from '../services/trainer-collaboration/index.js';

export const DATA_ACCESS_EXPORT_TRAINER_COLLABORATION_PROJECTION_SCHEMA_VERSION =
  3 as const;
export const DATA_ACCESS_EXPORT_TRAINER_COLLABORATION_SURFACE_ID =
  'trainer_collaboration_relationships_and_scope_history' as const;

const RELATIONSHIP_STATUSES = ['invited', 'active', 'revoked'] as const;
const EVENT_TYPES = [
  'invitation_created',
  'invitation_accepted',
  'relationship_revoked',
] as const;
const PROPOSAL_STATUSES = [
  'pending',
  'withdrawn',
  'applied',
  'rejected',
] as const;

type RelationshipStatus = (typeof RELATIONSHIP_STATUSES)[number];
type EventType = (typeof EVENT_TYPES)[number];
type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];
type TrainerReadScope = (typeof TRAINER_READ_SCOPES)[number];

type ExportComment = {
  authorRole: 'trainer';
  body: string;
  createdAt: string;
};

type ExportProposal = {
  proposalReference: string;
  authorRole: 'trainer';
  decisionRole: 'client';
  proposalType: 'workout_template_metadata_patch';
  status: ProposalStatus;
  targetType: 'workout_template';
  targetReference: string;
  expectedRevision: string;
  before: Record<string, unknown>;
  patch: Record<string, unknown>;
  message: string | null;
  createdAt: string;
  withdrawnAt: string | null;
  resolvedAt: string | null;
  appliedRevision: string | null;
  appliedSyncOperationReference: string | null;
};

export type DataAccessExportTrainerCollaborationProjection = {
  schemaVersion: typeof DATA_ACCESS_EXPORT_TRAINER_COLLABORATION_PROJECTION_SCHEMA_VERSION;
  surfaceId: typeof DATA_ACCESS_EXPORT_TRAINER_COLLABORATION_SURFACE_ID;
  relationships: readonly {
    relationshipReference: string;
    subjectRole: 'client' | 'trainer';
    status: RelationshipStatus;
    scopes: readonly TrainerReadScope[];
    createdAt: string;
    acceptedAt: string | null;
    revokedAt: string | null;
    lifecycle: readonly {
      eventType: EventType;
      createdAt: string;
    }[];
    comments: readonly ExportComment[];
    proposals: readonly ExportProposal[];
  }[];
};

const statusSet = new Set<string>(RELATIONSHIP_STATUSES);
const eventTypeSet = new Set<string>(EVENT_TYPES);
const proposalStatusSet = new Set<string>(PROPOSAL_STATUSES);
const scopeSet = new Set<string>(TRAINER_READ_SCOPES);

const parseStatus = (value: string): RelationshipStatus => {
  if (!statusSet.has(value)) {
    throw new Error('Invalid trainer relationship status in data export');
  }
  return value as RelationshipStatus;
};

const parseEventType = (value: string): EventType => {
  if (!eventTypeSet.has(value)) {
    throw new Error('Invalid trainer relationship event in data export');
  }
  return value as EventType;
};

const parseProposalStatus = (value: string): ProposalStatus => {
  if (!proposalStatusSet.has(value)) {
    throw new Error('Invalid trainer proposal status in data export');
  }
  return value as ProposalStatus;
};

const parseScopes = (values: readonly string[]): TrainerReadScope[] => {
  const unique = new Set<string>();
  for (const value of values) {
    if (!scopeSet.has(value) || unique.has(value)) {
      throw new Error('Invalid trainer relationship scopes in data export');
    }
    unique.add(value);
  }
  if (unique.size === 0) {
    throw new Error('Empty trainer relationship scopes in data export');
  }
  return TRAINER_READ_SCOPES.filter((scope) => unique.has(scope));
};

export const projectDataAccessExportTrainerCollaboration = (
  records: DataAccessExportTrainerCollaborationRecords,
  subjectUserId: string,
): DataAccessExportTrainerCollaborationProjection => {
  const ownerUserId = subjectUserId.trim();
  if (!ownerUserId) {
    throw new Error('Missing trainer collaboration export subject');
  }

  const relationshipIds = new Set(records.relationships.map((row) => row.id));
  const eventsByRelationship = new Map<
    string,
    { eventType: EventType; createdAt: string }[]
  >();
  for (const event of records.events) {
    if (!relationshipIds.has(event.relationshipId)) {
      throw new Error('Trainer export event is outside subject relationships');
    }
    const events = eventsByRelationship.get(event.relationshipId) ?? [];
    events.push({
      eventType: parseEventType(event.eventType),
      createdAt: event.createdAt.toISOString(),
    });
    eventsByRelationship.set(event.relationshipId, events);
  }

  const commentsByRelationship = new Map<string, ExportComment[]>();
  for (const comment of records.comments) {
    if (!relationshipIds.has(comment.relationshipId)) {
      throw new Error(
        'Trainer export comment is outside subject relationships',
      );
    }
    const relationship = records.relationships.find(
      (row) => row.id === comment.relationshipId,
    );
    if (!relationship || relationship.trainerUserId !== comment.trainerUserId) {
      throw new Error('Trainer export comment has invalid author provenance');
    }
    const comments = commentsByRelationship.get(comment.relationshipId) ?? [];
    comments.push({
      authorRole: 'trainer',
      body: comment.body,
      createdAt: comment.createdAt.toISOString(),
    });
    commentsByRelationship.set(comment.relationshipId, comments);
  }

  const proposalsByRelationship = new Map<string, ExportProposal[]>();
  for (const proposal of records.proposals) {
    const relationship = records.relationships.find(
      (row) => row.id === proposal.relationshipId,
    );
    if (
      !relationship ||
      relationship.trainerUserId !== proposal.trainerUserId ||
      relationship.clientUserId !== proposal.clientUserId ||
      proposal.proposalType !== 'workout_template_metadata_patch' ||
      proposal.targetType !== 'workout_template'
    ) {
      throw new Error('Trainer export proposal has invalid provenance');
    }
    const proposals =
      proposalsByRelationship.get(proposal.relationshipId) ?? [];
    proposals.push({
      proposalReference: `proposal-${proposals.length + 1}`,
      authorRole: 'trainer',
      decisionRole: 'client',
      proposalType: 'workout_template_metadata_patch',
      status: parseProposalStatus(proposal.status),
      targetType: 'workout_template',
      targetReference: proposal.targetId,
      expectedRevision: proposal.targetRevision.toString(),
      before: proposal.beforeSnapshot,
      patch: proposal.patch,
      message: proposal.message,
      createdAt: proposal.createdAt.toISOString(),
      withdrawnAt: proposal.withdrawnAt?.toISOString() ?? null,
      resolvedAt: proposal.resolvedAt?.toISOString() ?? null,
      appliedRevision: proposal.appliedRevision?.toString() ?? null,
      appliedSyncOperationReference: proposal.appliedSyncOperationId,
    });
    proposalsByRelationship.set(proposal.relationshipId, proposals);
  }

  return {
    schemaVersion:
      DATA_ACCESS_EXPORT_TRAINER_COLLABORATION_PROJECTION_SCHEMA_VERSION,
    surfaceId: DATA_ACCESS_EXPORT_TRAINER_COLLABORATION_SURFACE_ID,
    relationships: records.relationships.map((row, index) => {
      const subjectRole =
        row.clientUserId === ownerUserId
          ? 'client'
          : row.trainerUserId === ownerUserId
            ? 'trainer'
            : null;
      if (!subjectRole) {
        throw new Error('Trainer relationship is outside export subject');
      }
      return {
        relationshipReference: `relationship-${index + 1}`,
        subjectRole,
        status: parseStatus(row.status),
        scopes: parseScopes(row.scopes),
        createdAt: row.createdAt.toISOString(),
        acceptedAt: row.acceptedAt?.toISOString() ?? null,
        revokedAt: row.revokedAt?.toISOString() ?? null,
        lifecycle: eventsByRelationship.get(row.id) ?? [],
        comments: commentsByRelationship.get(row.id) ?? [],
        proposals: proposalsByRelationship.get(row.id) ?? [],
      };
    }),
  };
};
