# Testing

Project setup and test runtimes live in [`apps/lynvo/vitest.config.ts`](../../apps/lynvo/vitest.config.ts) (`node`, `workerd`, `client`) and [`apps/lynvo/playwright.config.ts`](../../apps/lynvo/playwright.config.ts) (`tests/e2e/`). This doc records only the judgment calls config cannot enforce.

## Keep bar

- **Proof is not always a permanent test.** Every fix needs observed verification recorded in the PR. Keep a permanent test only when it guards a realistic regression that TypeScript, decoders, Oxlint, and existing suites miss.
- **Always ship focused tests for high-consequence boundaries:** auth and HMAC sessions, session revocation, TV pairing, CSRF / `/api/share`, per-account DO isolation, SQLite storage triggers, outbound SSRF guards, Plugin Server Protocol contracts, and migrations.
- **Extend before adding.** Add a case to an existing suite, property test (`*.prop.test.ts`), or golden fixture table (`apps/lynvo/tests/fixtures/`) at the lowest layer that reproduces the bug rather than creating a standalone file for one fix.
- **Test observable behavior through public interfaces**, not private wiring or mock-call mirrors.

## Why E2E is local-only

CI runs `pnpm test`, `pnpm release:check`, and the generated Plugin Server contract suite, but does **not** run Playwright E2E (`pnpm test:e2e`). Some defects (offline service-worker shells, prerendered asset wiring, real Chromium clipboard/share behavior) appear only against the finished build—run `pnpm test:e2e` locally before opening a runtime-affecting PR and before tagging a release.

## Waiting for async work

Wait on the real completion signal—an HTTP response, a delivered realtime message, a `dataVersion` increment, or a DOM state transition—never on sleeps or polling loops. Use fake timers only for genuinely time-based behavior (leases, debounces, highlight timeouts, retention windows).

## Build audit contract

`pnpm audit:build` (`apps/lynvo/scripts/audit-build.ts`) reports compressed JS/CSS/HTML sizes (informational targets—do not turn them into arbitrary hard caps) and fails hard on real release regressions: preloaded `geist-mono-highlight`, dev-only auth strings in the Worker bundle, or leaked `.dev.vars` / `.env` / `.map` files in `.cloudflare/output`.
