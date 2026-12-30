# Development

## First checkout

Install the pinned Node ([`.node-version`](../../.node-version)) and pnpm ([`package.json`](../../package.json)) versions, install dependencies, and copy the local secret templates:

```sh
pnpm self-update "$(node -p "require('./package.json').packageManager.split('@').pop()")"
pnpm runtime set node "$(cat .node-version)" --global
pnpm install --frozen-lockfile
[ -e apps/lynvo/.dev.vars ] || cp apps/lynvo/.dev.vars.example apps/lynvo/.dev.vars
[ -e apps/lynvo-plugin-server/.dev.vars ] || cp apps/lynvo-plugin-server/.dev.vars.example apps/lynvo-plugin-server/.dev.vars
```

### Local secrets

| File                                 | Variable                                   | How to set it                                                                                |
| ------------------------------------ | ------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `apps/lynvo/.dev.vars`               | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud OAuth client with redirect URI `http://localhost:5173/api/auth/callback/google` |
| `apps/lynvo/.dev.vars`               | `PLUGIN_CREDENTIAL_ENCRYPTION_KEY`         | Generate once with `openssl rand -base64 32`                                                 |
| `apps/lynvo/.dev.vars`               | `SESSION_SIGNING_KEY`                      | Defaults in `.dev.vars.example`, or generate with `openssl rand -base64 32`                  |
| `apps/lynvo-plugin-server/.dev.vars` | `TMDB_API_READ_ACCESS_TOKEN`               | Optional; required for posters and episode stills                                            |

> [!WARNING]
> Keep `PLUGIN_CREDENTIAL_ENCRYPTION_KEY` stable for the lifetime of your local database—changing it makes existing encrypted Plugin Credentials unreadable. Never commit `.dev.vars`, `.env`, credentials, test links, or local database state.

## Running dev servers

```sh
pnpm dev
```

Applies `apps/lynvo/migrations/` to local D1 and starts Vite, the app Worker, the auxiliary managed Plugin Server, and a 1-minute local cron trigger in one process on `http://localhost:5173`. Press `q` + Enter to stop cleanly.

- **Single process:** Do not start a second app server or run `pnpm dev:plugin-server` beside `pnpm dev`. Use `pnpm dev:plugin-server` only when debugging the Plugin Server Worker in isolation.
- **Without Google OAuth:** Run `pnpm dev:no-auth` to sign every request in as a fixed local account in D1. Cross-site checks, usage limits, and extraction behave normally; use `pnpm dev` to test signed-out or OAuth flows.
- **Log format:** Terminals get compact single lines; agents and piped output get full JSON wide events. Override with `--json` or `DEV_LOGS=json|readable`.
- **Config restarts:** Restart `pnpm dev` after editing `vite.config.ts` or any `cloudflare.config.ts`. Run `pnpm --filter @lynvo/app cf-typegen` after binding changes (`pnpm typecheck` also runs it).
- **`server.forwardConsole`:** Kept explicitly set in `apps/lynvo/vite.config.ts` so human and agent runs do not thrash each other's Vite dependency cache.

> [!WARNING]
> Local D1 tracks migrations by filename—editing an already-applied migration never re-runs it. Compare `PRAGMA table_info(<table>)` against the SQL and repair or wipe disposable local state instead of adding a repair migration.

## Seed the library

```sh
pnpm dev:seed
pnpm dev:seed --size full
```

- Runs with `dev:no-auth`, stays on port `5173` (set `LYNVO_SEED_ORIGIN` to match if passing `--port`), and launches three local Custom Plugin Servers (`apps/lynvo/scripts/serve-seed-plugin-servers.ts`) that exit with the dev server.
- Available sizes live in `apps/lynvo/scripts/seed-sizes.ts`: `empty`, `small`, `docs`, `library` (default), `large`, `full`, `most`, and `widest`.
- Keep the `docs` seed fixtures unchanged unless retaking checked-in docs screenshots; add new test listings in `apps/lynvo/scripts/seed-listings.ts`.
- Use `pnpm preview` rather than `pnpm dev:seed` for production bundle measurements.

## Inspect local state (Local Explorer)

- **Human UI:** `http://localhost:5173/cdn-cgi/local/explorer/`
- **Agent API:** `http://localhost:5173/cdn-cgi/local/explorer/api`

```sh
curl -sS http://localhost:5173/cdn-cgi/local/explorer/api/d1/database
curl -sS -X POST "http://localhost:5173/cdn-cgi/local/explorer/api/d1/database/$local_database_id/raw" \
  -H 'Content-Type: application/json' \
  --data '{"sql":"SELECT name FROM sqlite_master ORDER BY name"}'
```

Keep agent queries read-only (`SELECT`), never bypass application write paths, and never point inspection tools at production.

## Runtime browser testing (MCP)

Use [chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp) against `pnpm dev:no-auth`. It is registered in `.agents/mcp.json` and launches an isolated Chrome profile—never attach to a personal browser session.

On macOS GUI apps where `pnpm` is not on `PATH`, install it globally (`pnpm add -g chrome-devtools-mcp`) and configure the absolute binary path in user-level MCP settings.

## Test TV Bro-specific UI

- Open **Settings → Development** in dev and enable **Use TV Bro-specific UI** (production redirects `/settings/development` to `/settings/general`).
- For signed-out TV pages, configure a Chrome custom device at `960 × 540` with user-agent prefix `TV Bro/1.0`.
- **Freeze usage** in the same panel defaults to on in dev, skipping per-account daily/monthly counters while keeping global and Plugin Server limits active. Turn it off when testing usage accounting.

## Assets, screenshots, and fonts

- **Docs screenshots:** Install Chromium once (`pnpm --filter @lynvo/app exec playwright install chromium`), start `pnpm dev:seed`, then run `pnpm screenshots:capture` (`--list`, `--dry-run`, `--only <prefix>`).
- **AVIF copies:** WebP files are the sources. After editing one, run `pnpm --filter @lynvo/app images:avif` (CI checks with `--check`). New docs screenshots need a crop entry in `apps/lynvo/scripts/share-card.ts`. Never save a source smaller than its rendered size.
- **OG link previews:** After changing public, docs, or changelog titles, heroes, or screenshots, rebuild and run `pnpm --filter @lynvo/app images:share` (CI checks with `--check`).
- **Icons & install shots:** Run `pnpm --filter @lynvo/app images:icons`. Keep the iOS icon opaque so iOS does not fill transparent regions with black.
- **Fonts:** Run `pnpm --filter @lynvo/app fonts:subset` and verify with `fonts:verify` against a running `pnpm dev:seed`.

## Preview and browser E2E

Preview the production bundle against local bindings (no deploy; `dev:no-auth` is stripped):

```sh
pnpm preview
```

Run Playwright E2E against the finished build (CI does not run E2E):

```sh
pnpm --filter @lynvo/app exec playwright install chromium-headless-shell
pnpm --filter @lynvo/app build
pnpm test:e2e
```

## Quality gates

Run every gate from the repository root before handoff:

```sh
pnpm typecheck
pnpm check
pnpm test
pnpm build
pnpm audit:build
pnpm test:e2e
pnpm release:check
```

- Run `pnpm lint:boundaries` after moving modules or changing imports.
- Oxlint upgrades can surface new diagnostics because warnings fail by config—fix them in the bump PR rather than loosening rules.
- For docs-only changes, verify changed links and run `pnpm lint:markdown` plus affected doc tests. Never deploy as verification.
- See [testing](../internals/06_testing.md) for the test keep bar and `audit:build` contract.
