# Observability and failure debugging

Use this runbook to trace failed extractions, rate limits, stale sessions, Android share-target behavior, or Plugin Server errors in production.

## Wide-event correlation

Both Workers emit one JSON wide event per request via `@dg02002/lynvo-plugin-server-protocol/wide-event` (all errors and slow requests are kept; fast routine requests sample by `LOG_SAMPLE_RATE`). Lynvo wide events never log Source URLs, credentials, or cookies.

- **Request ID:** `lynvo` and `lynvo-plugin-server` log `requestId`; Custom Plugin Servers receive it in `x-operation-id` (`first10-plugin-server` logs `operationId`).
- **Report issue payload:** Includes Source URL, File URL (if a child item failed), last result, timestamp, Plugin ID, and `requestId`. Missing `requestId` means the request never reached the `lynvo` Worker; a **Loaded** report may have been sampled out.
- **Share target fields:** `POST /api/share` logs `shareOutcome`, `shareFetchSite`, and `shareSignedIn`.

## Query Cloudflare telemetry

List profiles with `cf auth list`, then query each account hosting a relevant Worker:

```sh
cf o11y telemetry query --profile PROFILE \
  --query-id report --preview --view events \
  --timeframe-from "$(( ($(date +%s) - 86400) * 1000 ))" \
  --timeframe-to "$(( $(date +%s) * 1000 ))" \
  --parameters-filter-combination or \
  --parameters-filters '[
    {"key":"requestId","operation":"includes","type":"string","value":"REQUEST_ID"},
    {"key":"operationId","operation":"includes","type":"string","value":"REQUEST_ID"}
  ]'
```

Inspect `status`, `errorCode`, `errorMessage`, `durationMs`, `pluginServerId`, `pluginId`, and `upstreamMs`.

## Failure diagnosis

| Evidence                                   | Likely cause                                         | Next check                                                                                    |
| ------------------------------------------ | ---------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| No `requestId` in report                   | Browser/network failure before the Worker            | Check connectivity, extensions, or offline SW interception                                    |
| App `429`                                  | Rate limit or managed usage quota                    | Check `Retry-After`, `rateLimited`, and usage counters                                        |
| App `503` without Plugin Server event      | App Worker binding or DO failure                     | Inspect `lynvo` Worker and Durable Object error events                                        |
| Plugin Server `5xx` or `TEMPORARY_FAILURE` | Plugin Server or upstream Source outage              | Check Plugin Server logs and `upstreamMs`                                                     |
| `UnauthorizedError` / `401`                | Expired/revoked session or stale tab state           | Check session status request and sign-in state                                                |
| Worker `200` + client decode error         | Contract drift                                       | Compare response content type and JSON against `packages/plugin-server-protocol/docs/spec.md` |
| Android share prefills instead of saving   | `shareSignedIn: false` or untrusted `shareFetchSite` | Check `shareOutcome`, `shareFetchSite`, and `shareSignedIn` on `POST /api/share`              |

The browser retries transient network errors, `503` responses, and short `429` hints up to twice (each attempt gets a fresh `requestId`). If all attempts fail, reproduce locally with a credential-free Source URL.
