# Extraction failure runbook

Use this runbook when a user reports that Extraction failed after the browser
was idle, or when the Lynvo client shows a transient, rate-limit, session, or
Plugin Server error.

## Read the report

**Report issue** sends the Source URL, the File URL when a file inside the
Saved link failed, the result, the time, the Plugin, and a Request ID. The
result is the last time Lynvo loaded that Saved link or failed to open one of
its files. A report without a Request ID means the browser never reached the
Worker.

## Search the logs

One ID covers the whole request. The `lynvo` and `lynvo-plugin-server` Workers
log it as `requestId`. A Custom Plugin Server receives it in the
`x-operation-id` header; `first10-plugin-server` logs it as `operationId`.
Failed requests are always logged. Successful fast requests are sampled, so a
report that says **Loaded** may have no matching event.

Search each Cloudflare account that runs one of these Workers. `cf auth list`
shows the saved profiles. Replace the profile and the ID, and set the timeframe
around the time in the report:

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

Inspect `errorCode`, `errorMessage`, `status`, `durationMs`, `pluginServerId`,
`pluginId`, and `upstreamMs`. Lynvo's own events never contain the Source URL.

## Interpret the result

| Evidence                                      | Likely cause                                                | Next check                                                                                               |
| --------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| No Request ID in the report                   | Browser/network failure before the Worker                   | Check connectivity, service-worker/browser extensions, and whether the retry attempts reached the origin |
| Application 429                               | Lynvo extraction rate limit or usage limit                  | Check `Retry-After`, the account/IP limit, and the usage event                                           |
| Application 503 with no Plugin Server event   | Auth-rate limiter, binding, or other application dependency | Check the application Worker dependency and Durable Object logs                                          |
| Plugin Server 5xx or `TEMPORARY_FAILURE`      | Plugin Server or upstream Source is unavailable             | Check the Plugin Server error and upstream duration                                                      |
| `UnauthorizedError` or session mismatch       | The browser resumed with stale session identity             | Check the session status request and sign-in state                                                       |
| Application success but client decode failure | Response contract or client compatibility issue             | Compare the response content type and body shape with the extraction API contract                        |

The browser retries network failures, 503 responses, and short 429 hints up to
two times, and each attempt gets its own Request ID. If all attempts fail,
reproduce with the same Source URL after removing credentials from it.
