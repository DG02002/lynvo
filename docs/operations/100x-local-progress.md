# 100x local progress

Physical Android phone and TV baselines remain intentionally deferred.

## Phase 4: account Durable Object and plain Hono backend

`UserRealtimeRoom` now owns each account's library, plugin servers, credentials,
remote commands and usage. D1 keeps users, sessions, device codes, pending
erasures and the custom server refresh index. The managed Plugin Server is
called over Workers RPC and returns the first folder page before the rest.

The minified Worker is 174 KB (58 KB gzipped), down from 5.7 MB. The target was
150 KB. About 8 KB of it is the D1 copy code that the follow-up release removes
once every account has moved.

The web client moves to the new API in Phase 5. The app does not run between
these two commits.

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
