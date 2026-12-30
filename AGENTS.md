# Lynvo

Lynvo is a link library for saving supported source URLs, extracting playable links, and opening them in external Android players. A Cloudflare Worker backed by D1 and per-account Durable Objects serves a prerendered React SPA and talks to a managed Plugin Server over Worker RPC.

It began with a simple Android TV problem: move a link from a phone or browser to a TV without typing a long URL with a remote. Keep the product simple, predictable, and useful as it grows.

## What makes Lynvo special?

We have over 100 users who rely on Lynvo across phones, desktops, and Android TV. Here is what we never compromise on.

### 1. A link library, not a media catalogue

Lynvo does not provide a catalogue, supply media, or decide what belongs in a user's Library. People add their own supported source URLs and stay responsible for having permission to access and play them. Saved links reflect the user's own selection.

### 2. Built around the player handoff

The core workflow is saving a link in a browser or Android share sheet, finding it on Android TV or another signed-in session, and opening it in Just (Video) Player, VLC for Android, MPV, or MX Player. Lynvo never streams media or owns playback position.

### 3. Fast on slow devices and TV remotes

Lynvo runs on budget Android phones, slow connections, and Android TV running TV Bro. Prerendered shells, local IndexedDB copies, bounded DOM virtualization, and low layout-read D-pad navigation keep it fast. Treat a lying spinner, stale label, or dropped realtime update as a product bug.

### 4. Source complexity stays in Plugin Servers

Source-specific resolution lives in Plugin Servers (`apps/lynvo-plugin-server` or Custom Plugin Servers) behind the versioned Plugin Server Protocol. Never pull Source-specific complexity into the Lynvo core.

## A note from DG02002

I like ambitious ideas, simple systems, and software that feels obvious. Do not preserve complexity just because it already exists. Do not introduce machinery because it looks architecturally impressive. Understand the real constraint, then fight for the smallest model that makes the correct behavior unsurprising.

Channel both "measure twice, cut once" and "yagni". Fight scope creep. Try to honor the dev's intent in both a minimal and realistic fashion.

The rest of this document is meant to help you navigate the codebase and make changes effectively. Think of these instructions less as "hard rules", more as "good defaults". The developer's preferences should be able to override anything here.

## Protect production and local state

> [!CAUTION]
> Never run `cf deploy`, or any remote D1 command, from a development shell. CI owns all production migrations and deployments.

Use your judgment on defaults. Get the developer's approval before overriding an explicit requirement.

- **Never kill processes by pattern.** Never run `pkill -f`, pipe `pgrep` to `kill`, or kill a PID matched by name, path, or worktree string. Stop only a PID captured at launch or the verified owner of your dev port.
- **Keep Local Explorer read-only.** Prefer `SELECT` queries against `/cdn-cgi/local/explorer/api` and never mutate local state to bypass application write paths.
- **Keep secrets out of git and browsers.** Never commit `.dev.vars`, `.env`, credentials, test links, or local databases.

## Working locally

See [development](docs/operations/00_development.md) for setup, `.dev.vars`, `pnpm dev`, `pnpm dev:no-auth`, `pnpm dev:seed`, screenshots, and asset scripts.

## Hit every surface

The most common defect here is fixing only the path you tested. Before calling work done, walk every surface that applies and state which ones were touched.

- **Entry points:** Save page, Android share target (`POST /api/share`), Settings, Plugin configuration, link selection, playback check/server pick, Remote Play, and in-app docs (`/docs`, `/developer`).
- **Clients and profiles:** Desktop browser, mobile PWA, and Android TV / TV Bro ([TV Bro UI](docs/internals/04_tv-bro-ui.md)).
- **Sources:** Changes touching link resolution need a decision per Source adapter in `apps/lynvo-plugin-server/src/sources/`, even when the decision is that it does not apply.
- **Contracts:** Browser SPA (`apps/lynvo/app`), shared helpers (`apps/lynvo/shared`), Worker (`apps/lynvo/workers`), D1, Durable Objects, realtime messages, `@dg02002/lynvo-plugin-server-protocol`, and `create-lynvo-plugin-server/template/`.
- **Reverse states:** Retry, refresh, reconnect, reopen, remove, cancel, and sign out must leave a recoverable, truthful UI state.
- **Docs:** User-visible behavior belongs in in-app MDX (`apps/lynvo/app/features/site/docs/`). Durable constraints belong in `docs/internals/` or `docs/operations/`.

## Taste

Use the [docs index](docs/README.md#internals-in-reading-order) to read only what touches your change. Use the product terms in [glossary](docs/internals/00_glossary.md). Code and lint configs (`oxlint.config.ts`, `scripts/check-styles.mjs`, `.dependency-cruiser.cjs`, `knip.json`) are the source of truth for style and boundary enforcement—do not duplicate them in prose.

- **Probe beats speculate.** When an assumption disagrees with reality, run the experiment and believe what you saw. Keep scratch work outside the worktree.
- **Bounded external reads.** Route every outbound HTTP read through `apps/lynvo/workers/outbound-http.ts` or `@dg02002/lynvo-plugin-server-protocol` validated-fetch helpers.
- **Never silently discard errors.** Handle them, surface them to the user, or make an intentional discard explicit (`catch { return }`).
- **Generated UI primitives (`apps/lynvo/app/components/ui/`) are read-only.** Compose from outside; delete wholly unused components instead of hand-editing them.
- **Measure before adding machinery.** Do not add caches, queues, task orchestrators, or hard bundle-size gates without measured evidence.
- **Trust boundaries:** Read [SECURITY.md](SECURITY.md) and [security and auth](docs/internals/02_security-and-auth.md) before changing auth, sessions, `/api/share`, credentials, or outbound fetches.

## Verifying

- Use the smallest proof while iterating, then run the full gates in [development](docs/operations/00_development.md#quality-gates) before handoff.
- Follow [testing](docs/internals/06_testing.md) for the keep bar and async completion rules (wait on real signals, never sleeps or polling).
- Do not drive a browser or computer-use tool unless the developer explicitly asks or agrees. When they do, use the `chrome-devtools` MCP server (dedicated persistent profile) against `pnpm dev:no-auth`—never a personal browser session.
- For docs-only changes, verify changed links and run `pnpm lint:markdown` plus affected doc tests. Never deploy as verification.

## Pull requests

- Only open a PR when explicitly asked. One concern per PR, reviewable and revertible on its own.
- Use a clear, capitalized, imperative title with no trailing punctuation and no conventional commit prefix (`Auto-save same-origin Android WebAPK shares`, not `fix: ...`). Optionally prefix with a workspace scope (`plugin server: Add the OneDrive adapter`).
- Follow [`.github/pull_request_template.md`](.github/pull_request_template.md): problem, change, surfaces, scope, observed verification, model/harness credit, and `## Release Notes` with a blank line and one bullet (`- Added ...`, `- Fixed ...`, `- Improved ...`, or `- N/A`).
- Every claim in the PR body must be checkable against the diff. Review the premise, not only the diff.
- Attach before/after screenshots (or a short video for motion or timing) only when a maintainer asks for them. Upload media to GitHub—never commit PR-only assets.
- When monitoring an open PR, check CI statuses and review comments newer than the latest push, verify each finding against the source, fix real issues, explain why false positives were dismissed, and stop once all checks and reviews are green on the latest commit.

## Documentation

Correct outdated guidance in place. Most code changes need no doc update.

- **Single source of truth.** Never repeat the same fact across multiple docs, and never document rules already enforced by lint or obvious from reading the code.
- **`docs/internals/`:** Durable architectural decisions, cross-component constraints, and traps the code alone cannot show. Link to source; skip field lists, control-flow narration, file catalogs, and PR summaries.
- **`docs/operations/`:** Maintainer setup, release, and observability runbooks.
- **In-app MDX (`apps/lynvo/app/features/site/docs/`):** User-visible behavior—what it does, how to start, and anything unintuitive.
- Track active work in GitHub issues. Keep plans, research notes, and scratch files outside the worktree.
