# Backend Data Model Reference

Updated: 2026-08-24

This reference maps the current exported Drizzle schema surface and its ownership domains. Exact columns, types, constraints, indexes, foreign keys and migration history remain authoritative in `src/schema/**/*.ts` and `src/db/migrations/`.

`tests/documentation-reference.test.ts` compares the inventory below with `Object.keys(schema)` from `src/schema/index.ts`, so schema additions/removals cannot silently drift from this document.

## Ownership model

- account/auth/push, Labs, Social, Coach and Knowledge learning state are backend-owned;
- human-trainer collaboration is a separate cross-account authorization domain whose relationship rows require explicit invitation/acceptance and remain distinct from Social follows and AI Coach authority;
- private fitness entities use the revisioned synchronization contracts where applicable;
- Social/Stories, Labs and Knowledge learning state are server-authoritative domains outside private mobile `AppState` synchronization;
- Knowledge canonical articles and curriculum paths are service-shared backend authority, while `knowledgeLearningStates` is private account-owned exact-version learning evidence;
- the administrative control plane is restricted operational authority: account-scoped role/control rows follow account lifecycle, while audit history and feature flags are service-operational state;
- push delivery outbox rows are operational delivery state and must not expose reusable provider credentials;
- catalog/cache tables are server data/provider normalization surfaces, not mobile ownership authority.

## Exported schema inventory

<!-- schema-inventory:start -->

### Privacy, deletion and export

- `accountDeletionReceipts`
- `dataAccessExportAttemptLimits`
- `dataAccessExportRequests`
- `dataAccessExportArtifacts`
- `dataAccessExportDownloadGrants`
- `dataAccessExportCleanupOperations`

### Administrative control plane

- `adminAccountControls`
- `adminAuditEvents`
- `adminFeatureFlags`
- `adminRoleAssignments`

### Accounts, sessions and push

- `users`
- `devices`
- `pushDeviceRegistrations`
- `pushDeliveryOutbox`
- `sessions`
- `passwordResetTokens`

### Labs / Analyses

- `labDocuments`
- `labResultDrafts`
- `labResults`
- `labProcessingJobs`
- `labInterpretationRuns`

### Human trainer collaboration

- `trainerRelationships`
- `trainerRelationshipEvents`
- `trainerComments`
- `trainerProposals`

### Social and Stories

- `socialProfiles`
- `socialFollows`
- `socialFollowRequests`
- `socialBlocks`
- `socialStories`
- `socialStoryViews`
- `socialStoryCloseFriends`
- `socialStoryReplies`
- `socialStoryHighlights`
- `socialStoryHighlightItems`
- `socialStoryPushPreferences`
- `socialStoryLikes`
- `socialStoryReactions`
- `socialWorkoutPosts`
- `socialWorkoutReactions`
- `socialWorkoutComments`
- `socialNotifications`
- `socialWriteRateLimits`
- `socialReports`
- `socialModerationActions`
- `socialModerationRestrictions`
- `socialModerationRestrictionActions`
- `socialContentModerationRuns`
- `socialMediaAppeals`
- `socialMediaAssets`
- `socialMediaCleanupEvents`
- `socialMediaCleanupOperations`
- `socialMediaLegalHolds`
- `socialMediaReviewActions`
- `socialMediaReviewEvidenceExports`

### Private fitness state

- `workoutTemplates`
- `workoutSessions`
- `workoutSessionExercises`
- `workoutSets`
- `foodEntries`
- `mealTemplates`
- `nutritionTargets`
- `nutritionLibraryItems`
- `fitnessProfiles`
- `userLimitations`
- `recoveryCheckIns`
- `weightHistory`
- `bodyMeasurements`
- `trainingPrograms`
- `customExercises`

### Catalog/cache

- `exerciseCatalog`
- `foodCatalog`
- `foodCache`

### Revisioned sync

- `syncOperations`
- `conflicts`

### AI Coach

- `coachRuns`
- `coachAgentRuns`

### Knowledge canonical content

- `knowledgeConcepts`
- `knowledgeArticles`
- `knowledgeArticleVersions`
- `knowledgeArticleVersionConcepts`
- `knowledgeSources`
- `knowledgeClaims`
- `knowledgeClaimSources`
- `knowledgeQuizItems`
- `knowledgeQuizItemClaims`
- `knowledgeQuizItemConcepts`
- `knowledgePaths`
- `knowledgePathVersions`
- `knowledgePathSteps`

### Knowledge account learning state

- `knowledgeLearningStates`

<!-- schema-inventory:end -->

## Persistent-domain notes

### Administrative control plane

`adminRoleAssignments` stores persisted role authority for reviewed administrators; bootstrap allowlist authority remains configuration rather than a database row. `adminAccountControls` stores bounded account suspension state and a reason code. Both rows are account-scoped and cascade when the target account is deleted. `adminAuditEvents` stores bounded administrative action metadata and keeps historical events when an actor account is deleted by nulling the actor reference. `adminFeatureFlags` stores reviewed operational switches; updater identity is nullable on account deletion. Password hashes, refresh-token hashes, provider credentials, user-authored report snapshots and arbitrary operator notes do not belong in these tables.

### Push

`pushDeviceRegistrations` stores account/device routing eligibility. Registration ownership/device identity is derived from the authenticated backend session/device rather than accepted from the registration payload. `pushDeliveryOutbox` stores durable provider-neutral delivery work with claim/lease/retry/terminal state; raw reusable APNs/FCM credentials do not belong in ordinary outbox payload content.

### Labs

`labDocuments` and `labResultDrafts` represent the reviewable ingestion lifecycle. `labResults` is confirmed structured data. `labProcessingJobs` and `labInterpretationRuns` are operational/audit state and remain provider-gated.

### Human trainer collaboration

`trainerRelationships` stores the explicit client/trainer relationship, allowlisted read scopes and invited/active/revoked lifecycle timestamps. `trainerRelationshipEvents` stores bounded invitation-created, invitation-accepted and relationship-revoked history for that relationship. `trainerComments` stores bounded trainer-authored free-form collaboration comments with immutable trainer/client/relationship provenance, schema version, creation time and relationship-scoped idempotency; it is separate from Social comments and carries no direct mutation authority. C3 read endpoints project only purpose-specific granted fitness evidence and exclude user notes, raw JSON/session data and sync/device internals.

C4 adds `trainerProposals` for the reviewed `workout_template_metadata_patch` proposal type only. Each row stores exact relationship/trainer/client identities, exact workout-template UUID and captured target revision, a server-generated bounded metadata before-snapshot, an allowlisted metadata patch, optional bounded human message, relationship-scoped idempotency, and `pending|withdrawn` lifecycle timestamps. The table does not store arbitrary private template JSON or completed workout history. Reads revalidate the current client-owned target and expose `current`, `stale` or `unavailable` preview state. C4 has no Apply persistence path; target-domain mutation remains reserved for C5 explicit client confirmation and stale/revocation revalidation.

Participant/relationship foreign keys cascade so deletion cannot leave authorization-capable comment/proposal orphans. Revocation immediately blocks new protected reads, comments and proposal operations. Final proposal Apply/reject audit and subject-export hardening remain C5 work before production activation.

### Social / Stories

Social graph, Stories, interactions, notifications, moderation and managed media are server-authoritative. They do not participate in private revisioned fitness sync by default.

### Fitness sync

Workout, nutrition, profile/limitation/recovery, weight/measurement, program, custom-exercise and meal-template tables participate in explicit ownership/revision/idempotency/tombstone/conflict contracts where applicable.

### Coach

Coach run/agent-run rows persist typed execution history, provenance and trust state. Automatic proposal application remains prohibited; confirmation is explicit.

### Knowledge

Knowledge canonical content is service-shared backend state. Stable article identity is separated from immutable localized article versions. Concepts, claims, evidence sources and quiz references use relational identities; bounded quiz options remain JSONB because they have no independent query/ownership lifecycle. Draft/review/editorial state is not a mobile ownership domain and must not be exposed through the published-reader projection. Individual account deletion does not delete canonical Knowledge content.

`knowledgePaths` provides stable shared curriculum identity. `knowledgePathVersions` stores immutable localized reviewed curriculum versions, and `knowledgePathSteps` stores bounded ordered references to stable article identity plus one exact article-version identity. A published path version is reader-eligible only while every required step still matches the currently publication-eligible article version for that stable article/locale; material article updates therefore require a newly reviewed path version rather than silently rewriting old curriculum. Path order is navigation guidance, not mastery access control. The path API stores or returns no account enrollment, path-progress, XP, streak, rank, badge or duplicate completion authority; P18-E exact-version learning state remains the private account learning-evidence authority.

`knowledgeLearningStates` is a separate private account-owned domain keyed by authenticated user and exact article-version identity. It stores the minimum durable positive evidence required for informational `read`/`understood` state: read timestamp, optional understood timestamp, successful reviewed quiz-item identities, revision and audit timestamps. It does not store hidden answer keys, raw selected-answer text, provider payloads or model reasoning. The user foreign key cascades on account deletion; canonical article/article-version references are restricted so deleting one account never removes shared Knowledge. Database checks require a positive revision, array-shaped quiz evidence, non-empty quiz evidence for an understood row, and an understood timestamp no earlier than read evidence. The domain is outside revisioned fitness `AppState` sync and is included in the account data-access export projection.

When adding/removing an exported table, update this reference in the same change. The documentation contract test must stay green.