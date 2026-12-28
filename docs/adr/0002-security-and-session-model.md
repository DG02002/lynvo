# Keep the security and session model small

Lynvo is a link library, not a password manager. The earlier design added a
CSRF token cookie, per-request CSP nonces, a credential vault Durable Object, a
rate-limit Durable Object, and multi-step device sign-in and erasure. It
rejected real requests and slowed every page. The maintainer chose the smaller
model below. Do not add the removed parts back.

## Sessions

A session is a signed `__Host-session` cookie. The Worker checks its
HMAC-SHA256 signature with `SESSION_SIGNING_KEY`, so an ordinary request needs
no D1 read. D1 keeps the list of sessions shown in settings. The account's
Durable Object keeps the revoked session IDs and closes their connections.

Changing `SESSION_SIGNING_KEY` signs everyone out. The move from the old
`lynvo_session` cookie signs everyone out once, and there is no code that reads
the old cookie.

## Cross-site requests

A request that changes data, and the realtime connection, must come from Lynvo
itself. The Worker checks `Sec-Fetch-Site` and `Origin`. The one exception is
`/api/share`, which other apps post to. It saves directly only when the browser
reports that the user started the share. Any other share only fills in the form.

## Other boundaries

- The Content Security Policy is a fixed value in
  `apps/lynvo/public/_headers`.
- Rate limits use the Workers rate-limit binding.
- Plugin credentials are encrypted with AES-GCM in the account's Durable
  Object. The key is `PLUGIN_CREDENTIAL_ENCRYPTION_KEY`.
- Every outside address is checked before it is fetched. Private addresses are
  refused.

## Releases

Breaking changes are made in one step. There are no rollback jobs, because
Cloudflare refuses to roll a Worker back past a Durable Object change. Fix a
bad release with a new release.
