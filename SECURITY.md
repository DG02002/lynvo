# Security

Report suspected vulnerabilities privately through [GitHub private vulnerability reporting](https://github.com/DG02002/lynvo/security/advisories/new). Do not open a public issue or discussion with exploit details.

Include the affected package or Worker, version or commit, reproduction steps, security impact, and any suggested mitigation. Fixes are prioritized for `main` and the latest published npm package releases.

The rest of this file is for agents and maintainers auditing Lynvo or reviewing security reports. It defines who is trusted with what, which boundaries a real finding crosses, and what is intended. Design rationale and edge-case traps live in [security and auth](docs/internals/02_security-and-auth.md).

## The model in one paragraph

Lynvo runs on Cloudflare Workers with D1 (global lookup) and one `UserRealtimeRoom` Durable Object per account. Users sign in with Google only and receive an HMAC-SHA256-signed `__Host-session` cookie (`HttpOnly`, `Secure`, `SameSite=Lax`). Browser code talks only to Lynvo's same-origin API; the Worker owns session verification, per-account isolation, AES-GCM encrypted Plugin Credentials, Custom Plugin Server API keys, and SSRF-checked outbound fetches.

## Principals

| Principal                            | How it gets in                                                                    | What it may do                                                                                                                                                                                                                                          |
| ------------------------------------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unauthenticated visitor              | HTTPS to public pages, `/healthz`, `/api/version`, Google OAuth, TV pairing start | View public/docs pages, start Google sign-in, or open a short-lived TV pairing code. Cannot read or mutate account data.                                                                                                                                |
| Signed-in browser session            | Verified `__Host-session` cookie (not revoked in account DO)                      | Read and mutate only its own account's Library, settings, Plugin Servers, credentials, proxy keys, usage, and `/api/realtime` / Remote Play sockets.                                                                                                    |
| TV pairing screen                    | `DevicePairingRoom` pairing code + `pollSecret`                                   | Receive pairing status over WebSocket and exchange the secret **once** after a signed-in device approves the code.                                                                                                                                      |
| Android WebAPK share target          | `POST /api/share` (`application/x-www-form-urlencoded`)                           | Save directly only when signed in **and** `Sec-Fetch-Site` is `same-origin` (matching/absent `Origin`) or `none` (absent, `"null"`, or matching `Origin`). Every other request only redirects to prefill `/save#share=...` or `/auth/log-in#share=...`. |
| Managed Plugin Server                | Private Cloudflare service binding (`LYNVO_PLUGIN_SERVER`)                        | Run built-in Source extractors, managed usage accounting, and TMDB/TVmaze artwork lookups on behalf of the app Worker. Never directly browser-accessible.                                                                                               |
| Custom Plugin Server                 | User-registered HTTPS origin + bearer API key                                     | Receive extraction requests (plus user-configured proxy keys or Plugin Credentials only for user-assigned domains). Responses are contract-validated as untrusted data.                                                                                 |
| External Source URLs & media servers | Saved by a user or returned by a Plugin Server                                    | Untrusted input. Outbound fetches permit public HTTP/HTTPS hosts only—no private/loopback IPs, no URL credentials, capped redirects/size/timeout.                                                                                                       |

## A real finding crosses one of these

1. **No valid session → account access.** Any `/api/*` route or WebSocket reading or mutating account state without a valid, unexpired, unrevoked `__Host-session` cookie.
2. **Cross-account access.** One user reading, modifying, deleting, or receiving realtime/Remote Play events for another user's Durable Object or D1 rows.
3. **Revocation or replay bypass.** A revoked/erased session continuing to work on HTTP, `/api/share`, or `/api/realtime`; or a TV pairing code redeeming more than once or after expiry.
4. **CSRF.** Another website mutating account state, opening `/api/realtime`, or saving a link through `/api/share` without user confirmation in Lynvo.
5. **Credential or secret exposure.** Worker secrets, Custom Plugin Server API keys, decrypted Plugin Credentials, or user proxy keys leaking to browser responses, logs, error messages, or third-party hosts (including across redirects).
6. **SSRF / private-network access.** Outbound Worker fetches reaching private/loopback/link-local IPs or non-HTTP(S) schemes in production, or bypassing redirect/size/timeout caps.
7. **Script injection / CSP bypass.** Untrusted Source titles, URLs, Plugin Server responses, or local storage previews executing script in Lynvo's origin or bypassing `apps/lynvo/public/_headers`.

## Intended, not vulnerabilities

- **Cross-site `POST /api/share` prefilling `/save#share=...`.** Prefilling the field without saving or extracting is intentional so external pages cannot mutate an account or consume quota.
- **External player handoff.** Lynvo opens the URL the user chose in their selected Android player; content rights and player safety are outside Lynvo's boundary.
- **`LYNVO_NO_AUTH` and `localhost` Plugin Servers in development.** Strictly gated to local dev builds and verified absent from production output by `pnpm audit:build`.
- **Public `/api/version` and `/healthz`.** Intentionally unauthenticated for release verification and liveness.
- **TMDB / TVmaze artwork lookups.** Parsed titles from Saved links are queried by `lynvo-plugin-server` for posters and episode stills.
- **Static CSP and Fetch Metadata instead of CSP nonces or CSRF cookies.** Intentional trade-off documented in [security and auth](docs/internals/02_security-and-auth.md).
