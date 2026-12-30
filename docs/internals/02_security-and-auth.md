# Security and auth

Lynvo keeps its security model intentionally small. Do not reintroduce CSRF token cookies, per-request CSP nonces, separate credential-vault or rate-limit Durable Objects, or multi-step sign-in machinery—the smaller model enforces every boundary with lower latency and fewer failure modes.

Principals, real findings, and intended behaviors live in [SECURITY.md](../../SECURITY.md). Constants and headers live in source (`workers/auth.ts`, `workers/device-pairing-do.ts`, `workers/share.ts`, `workers/outbound-http.ts`, `public/_headers`, `cloudflare.config.ts`). This doc records only the non-obvious invariants and traps.

## Session and key rotation traps

> [!CAUTION]
> Rotating `SESSION_SIGNING_KEY` signs every user out immediately. Rotating `PLUGIN_CREDENTIAL_ENCRYPTION_KEY` makes every stored AES-GCM Plugin Credential unreadable.

- Ordinary requests verify the HMAC-signed `__Host-session` cookie without touching D1; revocation is enforced by `UserRealtimeRoom` (which also closes open WebSockets immediately). D1 backs only the session list shown in Settings.
- `LYNVO_NO_AUTH` is gated strictly to dev builds; never relax that gate or let dev auth strings reach production (`audit:build` enforces this).

## Why `/api/share` bypasses `guardOrigin`

`guardOrigin` (`apps/lynvo/workers/index.ts`) protects all mutations and `/api/realtime` with `Sec-Fetch-Site` + `Origin`. `POST /api/share` is excluded only so cross-site shares degrade gracefully to prefilling `/save#share=...` instead of returning `403`.

- Modern Chrome on Android sets the WebAPK's own origin as `initiator_origin` for Web Share Target `POST` navigations, sending `Sec-Fetch-Site: same-origin` (matching `Origin`) alongside `SameSite=Lax` cookies. Older or alternative shells may send `Sec-Fetch-Site: none`.
- Cross-site forms and `same-site` subdomains never save directly—they only prefill `/save#share=...` so external pages cannot mutate an account or consume extraction quota.

## Outbound HTTP traps

- Route every server-side fetch through `apps/lynvo/workers/outbound-http.ts` (or `@dg02002/lynvo-plugin-server-protocol` validated-fetch helpers) so redirects cannot bounce into private/loopback IPs or leak `Authorization`, `Cookie`, or `Proxy-Authorization` across origins.
- Pass `protectedOrigin` whenever sending user credentials or Plugin Server API keys so any cross-origin redirect fails outright.
- Production Workers also enable `global_fetch_strictly_public` as a runtime backstop.
