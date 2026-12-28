# Custom Plugin Server compatibility checklist

Use this before registering a Custom Plugin Server in Lynvo.

## Ownership boundary

- Lynvo defines the protocol and renders Plugin Server-provided metadata.
- The Custom Plugin Server owns its plugin logic, deployment, icons, status, and versions.
- Do not add source-specific code to Lynvo for Resolver Beta, File Source Delta, or similar services.

## Required endpoints

- `GET /manifest` returns the Plugin Server Manifest.
- `POST /verify` validates the bearer token Lynvo will use.
- `GET /usage` returns authenticated finite usage metrics for the bearer credential.
- `POST /extract` returns protocol nodes for a source URL or unresolved item.

## Manifest rules

- `protocolVersion` must be exactly `2.0`.
- `pluginServerId` is stable and namespaced, for example `com.example.plugin-server`.
- `displayName` is human readable.
- `plugins` lists at least one Plugin.
- `features.basicAuth` is `true` only when the server uses `request.basicAuth`.
  Credentials are never part of the target URL.

## Plugin metadata

Each entry in `plugins` includes:

- Stable `id`, unique in the manifest.
- Human readable `displayName`.
- `status`: `active`, `maintenance`, `degraded`, or `down`.
- `version`, updated when the Plugin changes.
- `matchers` for the URLs it handles. A `matchStrategy: "probe"` Plugin has no
  matchers and must not claim every URL with a wildcard.
- Direct HTTPS `iconUrl` in WebP, PNG, or SVG.

## Icon rules

- Use direct WebP URLs, not favicon proxy URLs.
- Serve icons from the Plugin Server or its own CDN.
- Keep icons small; the shared optimizer resizes WebP icons to fit within 256x256.
- Run image optimization as part of deploy, not as a one-off manual step.

## Contract tests

Custom Plugin Servers should validate:

- Manifest schema.
- Plugin metadata.
- Icon URLs.
- Duplicate Plugin ids.
- Extract response schema.
- Usage response schema and duplicate metric ids.

The shared local helpers are:

- `validatePluginServerManifestContract(value)`
- `validateExtractSuccessContract(value)`
- `validateUsageContract(value)`
- `parsePluginServerManifestContract(value)`
- `parseExtractSuccessContract(value)`
- `parseUsageResponseContract(value)`

Use the typed `parse*Contract` helpers when accepting live protocol values;
successful results expose `.value` and rejected results expose detailed
`.issues`. Use the `validate*Contract` helpers for diagnostics and contract
tests. Structural schemas are reserved for narrow decoding or display-only
paths.

The generated starter includes `tests/contract.test.ts` with the initial
contract checks. Keep those checks and add Source-specific fixtures before
you deploy a real Source implementation.
