# Sync conflict resolution API integration

This P7 slice validates the authenticated HTTP boundary added for backend-owned sync conflict choice.

The PostgreSQL integration suite exercises the real Fastify application and route registration. It registers users through `/v1/auth/register`, authenticates with the returned bearer token, seeds a bounded delete-versus-upsert conflict, and calls `POST /v1/sync/conflicts/:conflictId/resolve`.

The evidence covers:

- a successful `keep_local` tombstone choice;
- restart-safe replay returning the same revision with `duplicate: true`;
- visibility of the chosen delete through `/v1/sync/pull` from the prior cursor;
- rejection of a stale expected conflict revision;
- rejection of a cross-owner conflict ID;
- rejection of a device not owned by the authenticated user;
- rejection of unauthenticated resolution attempts;
- preservation of the pending conflict after rejected attempts.

The test does not deploy the backend, execute migrations outside CI, contact provider services, or activate any production capability. Mobile parsing and presentation remain separate slices.
