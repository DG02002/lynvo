# 100x local progress

Physical Android phone and TV baselines remain intentionally deferred.

Phase 4 backend baseline

- apps/lynvo Worker suite passes with 30 files and 242 tests.
- cf migrate dry-run requires manual retention of D1 migrations_dir.
- Existing UserRealtimeRoom WebSocket tests remain green.

## Account transition and Android sharing

Migration 0005 adds the account migration marker, erasure queue and refresh
schedule. It seeds ready servers once. D1 remains authoritative until the
account Worker takes over. Reconcile refresh rows at cutover because existing
writers still update the original table. Keep all source tables intact.

Expired and revoked session cleanup each process at most 200 rows per batch.
Local SQLite query plans use sessions_by_expires_at and sessions_revoked.
A closed socket no longer interrupts delivery to the remaining receivers.

Only authenticated form posts with Sec-Fetch-Site none and no conflicting
Origin queue extraction directly. Other shares prefill the form. Google login
uses a tab-local draft with a ten-minute validity window. The service worker
clears the old shell cache and caches immutable assets only. Navigation HTML
contains session data until the static shell migration.
