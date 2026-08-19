# Backend Data Model Reference

Updated: 2026-08-19

This reference maps the current exported Drizzle schema surface and its ownership domains. Exact columns, types, constraints, indexes, foreign keys and migration history remain authoritative in `src/schema/**/*.ts` and `src/db/migrations/`.

`tests/documentation-reference.test.ts` compares the inventory below with `Object.keys(schema)` from `src/schema/index.ts`, so schema additions/removals cannot silently drift from this document.

## Ownership model

- account/auth/push, Labs, Social and Coach state is backend-owned;
- private fitness entities use the revisioned synchronization contracts where applicable;
- Social/Stories and Labs are server-authoritative domains outside private mobile `AppState` synchronization;
- Knowledge canonical content is service-shared backend authority, not account-owned learning state or private fitness sync;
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

<!-- schema-inventory:end -->

## Persistent-domain notes

### Push

`pushDeviceRegistrations` stores account/device routing eligibility. Registration ownership/device identity is derived from the authenticated backend session/device rather than accepted from the registration payload. `pushDeliveryOutbox` stores durable provider-neutral delivery work with claim/lease/retry/terminal state; raw reusable APNs/FCM credentials do not belong in ordinary outbox payload content.

### Labs

`labDocuments` and `labResultDrafts` represent the reviewable ingestion lifecycle. `labResults` is confirmed structured data. `labProcessingJobs` and `labInterpretationRuns` are operational/audit state and remain provider-gated.

### Social / Stories

Social graph, Stories, interactions, notifications, moderation and managed media are server-authoritative. They do not participate in private revisioned fitness sync by default.

### Fitness sync

Workout, nutrition, profile/limitation/recovery, weight/measurement, program, custom-exercise and meal-template tables participate in explicit ownership/revision/idempotency/tombstone/conflict contracts where applicable.

### Coach

Coach run/agent-run rows persist typed execution history, provenance and trust state. Automatic proposal application remains prohibited; confirmation is explicit.

### Knowledge

Knowledge canonical content is service-shared backend state. Stable article identity is separated from immutable localized article versions. Concepts, claims, evidence sources and quiz references use relational identities; bounded quiz options remain JSONB because they have no independent query/ownership lifecycle. Draft/review/editorial state is not a mobile ownership domain and must not be exposed through the published-reader projection. Individual account deletion does not delete canonical Knowledge content. Future per-account learning state requires a separate account-owned schema and privacy/export/deletion contract.

When adding/removing an exported table, update this reference in the same change. The documentation contract test must stay green.
