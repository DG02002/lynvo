# @dg02002/lynvo-plugin-server-protocol

Versioned contract and runtime helpers for Lynvo-compatible Custom Plugin Servers (current wire version: `protocolVersion: "2.0"`).

Framework-agnostic and built for Cloudflare Workers or any runtime supporting standard Web APIs.

## Quick start

Scaffold a standalone Worker with the starter generator:

```sh
pnpm create lynvo-plugin-server@latest my-plugin-server
```

Or install the published package directly in a standalone project:

```sh
pnpm add @dg02002/lynvo-plugin-server-protocol
```

Inside the Lynvo monorepo, keep `"@dg02002/lynvo-plugin-server-protocol": "workspace:*"`. Never use `workspace:`, `link:`, `file:`, or relative paths in standalone Plugin Servers.

## What it provides

- Protocol schemas, TypeScript types, and error/request builders
- `createPluginServerRuntime` for `/manifest`, `/verify`, `/usage`, and `/extract`
- URL matcher helpers and Media Node builders (playable items, folders, groups, unresolved items)
- Outbound SSRF and bounded-fetch helpers (`fetchValidatedRedirects`, `isBlockedIpUrl`, `isLocalUrl`)
- Strict contract parsers (`parsePluginServerManifestContract`, `parseExtractSuccessContract`, `parseUsageResponseContract`) and diagnostic validators (`validate*Contract`)
- Server-only logging subpaths (`./wide-event`, `./dev-logs`, `./decoder`) kept off the root entry point so browser bundles cannot pull them in

Use `parse*Contract` at runtime (returns `.value` or `.issues`) and `validate*Contract` in contract tests and diagnostics. Structural schemas are for narrow decoding or display-only paths, not for accepting live Plugin Server responses.

## Compatibility

The npm package follows semver independently of the wire protocol. Lynvo accepts only the current `PROTOCOL_VERSION` (`"2.0"`) and rejects older manifests with `PROTOCOL_MISMATCH`—upgrade deployed Plugin Servers together when the wire version changes.

## Documentation

- [Protocol specification](docs/spec.md)
- [Plugin Server author guide](docs/author-guide.md)
- [Compatibility checklist](docs/compatibility-checklist.md)
- [Starter template](https://github.com/DG02002/lynvo/tree/main/packages/create-lynvo-plugin-server/template)

## License

Licensed under the [MIT License](LICENSE).
