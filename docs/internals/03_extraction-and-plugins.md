# Extraction and Plugin Servers

How extraction, server picking, and the public protocol/creator packages fit together across repositories.

Keep the three Plugin Server doc roles separate:

- **In-app `/developer` MDX (`apps/lynvo/app/features/site/docs/plugin-server/`):** Supported standalone author workflow.
- **`packages/plugin-server-protocol/docs/`:** Normative wire contract (`spec.md`, `author-guide.md`, `compatibility-checklist.md`).
- **This file:** Cross-component extraction/playback flow and monorepo package constraints.

## Extraction and player-handoff flow

```mermaid
sequenceDiagram
  box Account
    participant U as Browser / Android Share
    participant DO as UserRealtimeRoom + link-runner
  end
  box Plugin Boundary
    participant MPS as Managed Plugin Server (RPC)
    participant CPS as Custom Plugin Server (HTTPS)
  end
  box Playback
    participant PC as playback-check.ts
    participant Media as Candidate Media Servers
  end

  U->>DO: Save URL (queued)
  alt Built-in Plugin
    DO->>MPS: Worker RPC (idempotent usage lease if metered)
    MPS-->>DO: Media Nodes (first folder page streams early)
  else User-registered Custom Plugin Server
    DO->>CPS: Validated HTTPS POST /extract (Bearer + optional proxy/cred)
    CPS-->>DO: Media Nodes (strict parse*Contract validation)
  end
  DO-->>U: extraction.progress + sync.delta

  U->>PC: Click file -> POST /api/playback/pick
  par Probe preferred server first (5s head start)
    PC->>Media: Range: bytes=0-0 (preferred)
  and Probe mirror fallbacks in parallel
    PC->>Media: Range: bytes=0-0 (mirrors)
  end
  PC-->>U: First working server + rangeRequest -> Open Android player
```

- **First-page streaming:** Folder extractions show page 1 as soon as it arrives; the Bhadoo adapter starts its second dialect after `300 ms` if the first has not answered.
- **Certain vs. uncertain playback failures:** `findPlaybackProblem` (`apps/lynvo/workers/playback-check.ts`) blocks only on definitive server errors (`SOURCE_NOT_FOUND`, `SOURCE_QUOTA_EXCEEDED`, `LINK_EXPIRED`, `LINK_REJECTED`) so transient probe errors never stop the user from trying their Android player directly.
- **Error mapping boundary:** Map known protocol error codes to Lynvo copy at the app seam (`shared/extraction-error-codes.ts`). Raw Plugin Server text belongs only in secondary debug details.

## Strict single-version protocol policy

> [!WARNING]
> Lynvo accepts **only** the current `PROTOCOL_VERSION` (`"2.0"`) and rejects older manifests with `PROTOCOL_MISMATCH`. Never keep legacy decoders—when the contract changes, bump `PROTOCOL_VERSION`, update every Plugin Server, and deploy together (`verify.yml` deploys `lynvo-plugin-server` before `lynvo`).

## Package and external-consumer traps

- Inside this monorepo, depend on `"@dg02002/lynvo-plugin-server-protocol": "workspace:*"`.
- Outside this monorepo—including `packages/create-lynvo-plugin-server/template/` and the external consumer `first10-plugin-server`—always use a published semver version. Never leak `workspace:`, `link:`, `file:`, or relative paths into standalone projects.
- Run `pnpm release:check` (`scripts/verify-plugin-server-release.mjs`) to verify the packed protocol tarball and scaffolded starter end-to-end before publishing (`protocol-vX.Y.Z` before `creator-vX.Y.Z`).
- After publishing a protocol release, update `first10-plugin-server` to the published semver range and run its checks from its own repo.

## Common protocol failures

| Code / symptom                        | Check                                                                                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PROTOCOL_MISMATCH`                   | Compare Worker `/manifest` `protocolVersion`, installed protocol package, and `spec.md`.                                                         |
| `AUTH_INVALID`                        | Verify Worker bearer secret matches the registered key in Lynvo.                                                                                 |
| `UNSUPPORTED_URL`                     | Update Plugin `matchers` and metadata together, then rerun contract tests.                                                                       |
| `UNSUPPORTED_TARGET`                  | Confirm the Worker supports the emitted target kind (`url` vs. opaque `resourceId`).                                                             |
| Generated project pulls local package | Check generated `package.json` for `workspace:`, `link:`, `file:`, or relative paths and regenerate from published `create-lynvo-plugin-server`. |
