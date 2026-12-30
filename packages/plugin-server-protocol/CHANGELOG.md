# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the package
adheres to [Semantic Versioning](https://semver.org/).

The wire protocol has its own version. Each entry below states the version it
uses. From 0.3.0, Lynvo accepts only the current wire version.

## [Unreleased]

## [0.3.0] (2026-12-28)

Wire protocol version: `2.0`.

> [!IMPORTANT]
> Lynvo accepts only the current wire version (`2.0`). Update every Plugin Server to `0.3.0` and redeploy together.

### Changed

- Removed `isCompatibleProtocolVersion`. Set `protocolVersion` in the manifest from `PROTOCOL_VERSION`.
- Every `extensions` object is gone. What Lynvo read from it is now a normal
  field that the schemas check:
  - `extensions.lynvo.plugins` is `plugins` in the manifest, and it is required.
  - `extensions.lynvo.proxyProvider` is `proxyProvider` in the manifest.
  - `extensions.lynvo.isIncomplete` is `isIncomplete` in the response.
  - `extensions.lynvo.autoPick` is `autoPick` on a playable node. It sets the
    order in which Lynvo tries servers for the same file.
  - `extensions.lynvo.copyOnly` is the new node kind `page`, with a `url`. Build
    it with `createPageNode`.
- The response has `pluginId`, `pageTitle`, and `audio` at the top level. Names
  and icons come from the manifest, so the `plugin` object is gone.
- Each Plugin declares its URLs once, in `matchers`. Remove the `matchers` of the
  manifest and the `hosts` of a Plugin. Lynvo skips a Plugin that is `down`.
- Remove fields that had no effect: `auth`, `usage`, `features.password`,
  `features.lazyNodes`, `hasIcon`, `routesToPluginId`, `expirySource`,
  `usageDelta`, and the `x-lynvo-protocol-version` header.
- Remove `POST /discover`, `features.discovery`, and `handleDiscover`.
- Remove `getLynvoManifestExtension`. Read `manifest.plugins`.
- Replace Effect schema calls with `schema.decode(value)` for a result or
  `schema.parse(value)` for a throwing decoder. Await `validateBearerCredential`.
- Use `collectHtml` in Workers and `decodeHtmlEntities` in any runtime.
- Import request logging from the separate `./wide-event` entry point.
- Show request logs as short lines in a terminal with `createDevLogger` from the
  `./dev-logs` entry point. Agents and piped output still get JSON.
- Build your own validators with the small `./decoder` entry point.
- Use `isKeylessLocalRequest` to accept `localhost` requests without a key
  while a Plugin Server runs in development.
- Report `SOURCE_NOT_FOUND`, `SOURCE_QUOTA_EXCEEDED`, `SOURCE_DENIED`, or
  `SOURCE_UNAVAILABLE` when the Source is the reason for a failure. Use
  `readSourceError` or `createSourceError` to pick the code.
- Redirects share one deadline. Private endpoints return `no-store` and
  reject request bodies larger than 64 KiB before decoding.

## [0.2.0] (2026-12-08)

Highest supported wire version: `1.0`.

### Added

- Exported `UNSUPPORTED_URL_CODE` so clients can classify the protocol's
  URL-specific unsupported error without duplicating its code literal.
- `UNSUPPORTED_TARGET` is now available for non-URL extraction targets that a
  Plugin Server does not resolve; `UNSUPPORTED_URL` remains URL-specific.
- Exported `isBlockedIpUrl` and `isLocalUrl` for consistent outbound safety
  checks across Lynvo and Plugin Server Workers. They reject non-public IPv4
  and IPv6 literals, including IPv4-mapped, deprecated site-local, Teredo,
  6to4, deprecated 6to4-relay, and NAT64 forms, while leaving public DNS names
  untouched.
- Validated outbound fetch helpers: `fetchValidatedRedirects` validates every
  redirect hop and enforces a redirect cap, timeout, and response size limit.
  `readBoundedResponseText` and `readBoundedResponseJson` read a response body
  under a byte limit. Failures throw `ValidatedFetchError`, whose `code` is
  `TOO_MANY_REDIRECTS`, `INVALID_REDIRECT`, or `RESPONSE_TOO_LARGE`.
- `runWithRetries` retries an async operation according to a caller-supplied
  `decide` function, and `sleep` is the delay helper it uses by default.
- `validateBearerCredential` checks an `Authorization: Bearer` header against
  an expected key with a constant-time comparison.
- Node identity helpers: `hasNodeIdentity` and `requireNodeIdentity` check that
  a node has a `nodeUrl` or a `resourceId`. `requireNodeIdentity` throws an
  error with the message `NODE_IDENTITY_ERROR` when neither is present.
- `canPluginServerAttemptTarget` reports whether a manifest can handle an
  extract target, optionally scoped to one plugin ID. `describeExtractTarget`
  returns a readable string for a target, for logs and error messages.
- The specification documents `extensions.lynvo.copyOnly: true` on resolvable
  nodes that have a `nodeUrl`. It offers the URL for copying without treating
  the node as a folder or a playable link. The flat `"lynvo.copyOnly"` spelling
  is still accepted.

### Removed

- `getExtractTargetUrl` is removed. It returned the node's `nodeUrl` directly,
  so it could not represent resource-only nodes. Use
  `getExtractTarget(request)` instead. It returns `{ kind: "url", url }` for
  source requests and for nodes with a `nodeUrl`, or
  `{ kind: "resourceId", resourceId }` for nodes identified only by
  `resourceId`. Switch on `kind`, or pass the target to `describeExtractTarget`
  when you need a display string.

## [0.1.5] (2026-08-29)

Highest supported wire version: `1.0`.

### Added

- `ProtocolError` with a documented error-code-to-HTTP-status table
  (`PROTOCOL_ERROR_STATUS`). Extract implementations can throw typed
  failures instead of magic message strings; the runtime maps them to the
  protocol error envelope, the documented status, and a `Retry-After`
  header when `retryAfterSeconds` is provided. `PERMANENT_FAILURE`,
  `AUTH_REQUIRED`, and `NODE_EXPIRED` are now reachable from extract
  implementations instead of being schema-only codes.
- Node factory helpers: `createPlayableNode`, `createResolvableNode`, and
  `createGroupNode` construct schema-conforming Media Nodes and make
  required fields impossible to omit.
- `PROTOCOL_VERSION` constant for manifest authors, alongside the existing
  `SUPPORTED_PROTOCOL_VERSIONS`.
- Minor wire-version negotiation: `isCompatibleProtocolVersion` accepts any
  manifest whose major version matches, since minors are additive by
  contract. The manifest schema now accepts `1.x` and the spec documents
  the `X-Lynvo-Protocol-Version` request header Lynvo sends on every
  request.

- Proxy credentials are vendor-neutral on the wire: `proxy.provider` is an
  opaque identifier gated by the server's manifest declaration, so new
  providers need no protocol change.
- Per-extraction usage deltas: extract success responses may carry
  `usageDelta` entries (`id`, `used`, optional `unit`) matching `/usage`
  metric ids, so clients can update displayed allowances without polling.
- Every Media Node accepts an optional vendor `extensions` object, so vendors
  can add node-level data without adding top-level fields.
- Deferred extraction: extract success responses may carry a `pending`
  object (`retryAfterSeconds`, optional `resumeNodeId`) so poll-based
  sources can answer immediately instead of holding the request open.
  Clients re-issue the same request after the interval; the spec section
  "Deferred Extraction" defines the contract.

- Per-plugin proxy usage display (`proxyCreditUsage`) and BYO proxy key
  support (`proxy: { provider: "scrape-do", token }` on extract requests,
  gated by the manifest `extensions.lynvo.proxyProvider` declaration).
- `usageMultiplier` plugin metadata so servers can warn about multi-unit
  extractions before they run.

### Changed

- Usage metric `resetsAt` must now be an ISO 8601 timestamp; the spec
  already required it and the schema now enforces it.
- Spec: unknown non-extension fields are ignored rather than rejected
  (matching the additive-minor rule and actual decoding behavior), and the
  error-code-to-HTTP-status table is now part of the contract.

## [0.1.4] (2026-08-25)

Highest supported wire version: `1.0`.

### Added

- Match strategy declarations (`static` and `probe`) with probe as the
  lowest-priority fallback.
- Credential capability metadata on plugins (`domain-password`,
  `http-basic`).

## [0.1.3] (2026-08-20)

Highest supported wire version: `1.0`.

### Added

- Discovery endpoint contract (`/discover`) for URL-to-plugin matching.

## [0.1.2] (2026-08-14)

Highest supported wire version: `1.0`.

### Added

- Runtime helpers `createPluginServerRuntime` and request builders for
  source and node extraction.

## [0.1.1] (2026-08-08)

Highest supported wire version: `1.0`.

### Added

- Initial public contract: manifest, verify, usage, and extract schemas
  with shared Effect schemas on both sides.
