# Local development

## First checkout

Use the Node.js version in [`.node-version`](../../.node-version) and the pnpm
version in [`package.json`](../../package.json). Set up the pinned versions
with pnpm:

```sh
pnpm self-update "$(node -p "require('./package.json').packageManager.split('@').pop()")"
pnpm runtime set node "$(cat .node-version)" --global
```

Create a Google Cloud OAuth client for local sign-in.

## Install

From the repository root:

```sh
pnpm install --frozen-lockfile
[ -e apps/lynvo/.dev.vars ] || cp apps/lynvo/.dev.vars.example apps/lynvo/.dev.vars
[ -e apps/lynvo-plugin-server/.dev.vars ] || cp apps/lynvo-plugin-server/.dev.vars.example apps/lynvo-plugin-server/.dev.vars
```

Fill the Google OAuth values and the encryption key in
`apps/lynvo/.dev.vars`. Generate the encryption key with:

```sh
openssl rand -base64 32
```

Keep the same encryption key for the lifetime of a local environment. Replacing
it makes existing encrypted Plugin Credentials unreadable.

Register this redirect URI in the Google OAuth client:

```text
http://localhost:5173/api/auth/callback/google
```

Posters need a TMDB read access token in `apps/lynvo-plugin-server/.dev.vars`.
Never commit `.dev.vars`, `.env`, credentials, test links, or local database
state.

## Run the app

```sh
pnpm dev
```

`pnpm dev` applies `apps/lynvo/migrations/` to local D1 before starting the
app with the local Worker environment and auxiliary managed Plugin Server. Do
not use production bindings for local tests.

Run the managed Plugin Server alone when its Worker needs focused debugging:

```sh
pnpm dev:plugin-server
```

Regenerate the binding types after changing a `cloudflare.config.ts` file:

```sh
pnpm --filter @lynvo/app cf-typegen
```

The generated types are ignored by Git. `pnpm typecheck` creates them.

## Inspect local state

[Cloudflare Local Explorer](https://developers.cloudflare.com/workers/local-development/local-explorer/)
is available from the local development servers. For this repo,
the local human UI is:

```text
http://localhost:5173/cdn-cgi/local/explorer/
```

The agent API root is:

```text
http://localhost:5173/cdn-cgi/local/explorer/api
```

Keep the human and agent paths distinct. Agent integrations in this repo should
use the explicit `/cdn-cgi/local/explorer/api` endpoint.

Fetch the OpenAPI description before choosing an operation:

```sh
curl -sS http://localhost:5173/cdn-cgi/local/explorer/api
curl -sS http://localhost:5173/cdn-cgi/local/explorer/api/d1/database
```

For a read-only D1 inspection, replace the local database ID returned by the
second command:

```sh
local_database_id="replace-with-id"
curl -sS -X POST "http://localhost:5173/cdn-cgi/local/explorer/api/d1/database/$local_database_id/raw" -H 'Content-Type: application/json' --data '{"sql":"SELECT name FROM sqlite_master ORDER BY name"}'
```

The raw SQL endpoint can mutate local state, so agents should prefer read-only
`SELECT` statements, never bypass application write paths, and never point it at
production.

## Start local development with both Workers

Use `pnpm dev` from the repository root. It runs
`apps/lynvo/scripts/start-local-dev.ts`, which applies local D1 migrations and
starts one Vite server for the app, its Worker and the managed Plugin Server.
Do not start the Plugin Server in a second terminal for the normal app
workflow. The standalone command above is only for debugging that Worker.

In a terminal, each request is one short line, and repeated requests are
joined. Coding agents and piped output get the full JSON records instead. To
choose, run `pnpm dev --json`, or set `DEV_LOGS` to `json` or `readable`. The
same applies to `pnpm dev:seed` and `pnpm dev:no-auth`. Press `q` and Enter to
stop the server.

`vite.config.ts` sets `server.forwardConsole` because Vite turns it on only for
coding agents. The two setups would then rebuild each other's dependency cache
on every start.

The dev server also runs the scheduled work every minute, so waiting Saved links
continue on their own.

Local D1 records migrations by filename. A migration edited after it ran locally
never runs again, and the local tables no longer match the code. Compare
`PRAGMA table_info(<table>)` with the migration, then repair the local database
or reset the local state when its data is disposable. Never add a repository
migration for the repair.

Restart `pnpm dev` after changing `apps/lynvo/vite.config.ts` or a
`cloudflare.config.ts` file. Do not run a second app server next to the first.

## Runtime testing in a real browser

Coding agents can drive a real Chrome against the local app through the
[chrome-devtools MCP server](https://github.com/ChromeDevTools/chrome-devtools-mcp).
This lets agents verify runtime behavior instead of only reading code.

`.agents/mcp.json` registers the server for agent apps that read workspace
MCP configuration, using the portable `pnpm dlx` form. Clients with their own
MCP registry can use the same command, for example Codex:

```sh
codex mcp add chrome-devtools -- pnpm dlx chrome-devtools-mcp@latest
```

Clients launched from the macOS GUI may not resolve `pnpm` when spawning
servers; on such machines, override the command with the absolute path to the
globally installed `chrome-devtools-mcp` binary (install it with `pnpm add -g
chrome-devtools-mcp`) in user-level MCP configuration, which takes precedence
over the workspace entry.

Start the app for agent-driven testing with the fixed local development
account so no Google sign-in is needed:

```sh
pnpm dev:no-auth
```

Then ask the agent to test against `http://localhost:5173`, for example "open
the library and report console errors and failed network requests" or "run a
Lighthouse audit of the sign-in page". Combine the browser's device emulation
with the `TV Bro/1.0` user-agent prefix to exercise the TV layout.

The MCP server launches Chrome with a dedicated persistent profile, separate
from your personal Chrome profile. State in that profile persists between runs,
and it never attaches to a personal browser session.

## Seed the library

Start the app with the sample Saved links, Plugin Server settings, and device
sessions in one command:

```sh
pnpm dev:seed
```

Choose how much to load with `--size`. The command replaces the Saved links from
an earlier size, so you can switch between them:

```sh
pnpm dev:seed --size full
```

| Size      |  Saved links | Use it to test                                         |
| --------- | -----------: | ------------------------------------------------------ |
| `empty`   |            0 | The empty library                                      |
| `small`   |            3 | A new account                                          |
| `docs`    |           45 | The library in the checked-in screenshots              |
| `library` |           53 | Default: `docs` plus film and series listings          |
| `large`   |          250 | A busy account, a long season, deep folders            |
| `full`    |  about 4,300 | A realistic library that fills the 3 MB of storage     |
| `most`    | about 11,800 | The most links that fit, each as small as possible     |
| `widest`  |            1 | The biggest single folder that fits, with 15,263 files |

`apps/lynvo/scripts/seed-sizes.ts` defines the sizes. Keep `docs` unchanged
unless you retake the screenshots, because it sets the names and order they
show. Add test data to `apps/lynvo/scripts/seed-listings.ts` instead.

The listings in `library` resolve for real. The local Media Index Plugin Server
returns several servers for each file, and the servers answer with a video, a
missing file, a used-up download limit, a refusal, too many requests, an outage,
a web page, or nothing at all. Episodes rotate through these cases, so one
season shows every playback error. The videos are one byte long and do not play.

For network testing, the development server loads individual icons and
compresses JavaScript and CSS for browsers that advertise Brotli or gzip.
Vite still sends development modules, source maps and hot reload code.
Use `pnpm preview` for production bundle measurements.

`pnpm dev:seed` signs you in like `pnpm dev:no-auth`, and the dev server keeps
its port instead of moving to a free one. The launcher seeds the origin from
`LYNVO_SEED_ORIGIN`, which defaults to `http://localhost:5173`. With `--port`,
set `LYNVO_SEED_ORIGIN` to the same port, or the launcher exits before
migrations.

The launcher also serves three small Custom Plugin Servers from
`apps/lynvo/scripts/serve-seed-plugin-servers.ts`, so the Plugins and proxy
settings pages show every state. Each one has its own Plugins, defined with the
ports, names, usage, and enabled/proxy states in
`apps/lynvo/scripts/seed-plugin-servers.ts`. They use the real protocol package
and need no API key. Proxy keys and balances are in
`apps/lynvo/shared/docs-seed-constants.ts`.

The Plugin Servers stop when the dev server exits. When another program uses
one of their ports, the command stops with an error.

## Capture the screenshot manifest

Install Playwright's Chromium browser once after installing dependencies:

```sh
pnpm --filter @lynvo/app exec playwright install chromium
```

Keep `pnpm dev:seed` running as above, then capture the checked-in screenshot
manifest:

```sh
pnpm screenshots:capture
```

The runner reseeds the selected scenarios before opening isolated browser
contexts. Use `--list` to print shot names, `--dry-run` to inspect selected
routes and outputs, or `--only <name-or-prefix>` to retake a subset. Documentation
shots follow each manifest entry's framing option and write finished assets under
`apps/lynvo/app/features/site/docs/images/`; marketing captures stay in the
ignored `apps/lynvo/.screenshots/intermediates/` directory. Every context,
TV Bro included, uses a 960 × 540 (TV) or context-default browser viewport at
device scale factor 2 so the framed assets stay sharp. Shots that need another
device in the Remote Play device list declare `companionReceiver`; the runner
opens that second signed-in page and keeps it connected until the capture ends.

## Test TV Bro-specific UI

Run `pnpm dev`, sign in, and open Settings > Development. Turn on **Use TV
Bro-specific UI**, then open the library. The setting applies only to the
current browser and is available only in the development build. Turn it off to
return to the standard browser UI.

To test the TV Bro layout before signing in, configure a Chrome custom device
with the desired TV dimensions and prepend `TV Bro/1.0` to its user-agent
string. The development build recognizes that prefix, so the sign-in and device
sign-in pages can be tested without an authenticated session. Production still
requires TV Bro's native bridge.

The same settings section contains **Freeze usage** for local extraction
testing. It is enabled by default in development builds and skips Lynvo's
per-account daily and monthly usage counters for that browser; global capacity
and Plugin Server limits still apply. Turn it off when you need to test usage
accounting.

Public builds do not include the Development settings UI. A direct request to
`/settings/development` redirects to `/settings/general` instead.

## Update pictures

The WebP files are the sources. After adding or changing one, create its AVIF
copies:

```sh
pnpm --filter @lynvo/app images:avif
```

The script encodes each picture at several widths. For every copy it picks the
lowest quality at which the worst 1% of the picture still matches the original,
so text and posters stay sharp and flat screens stay small. Only changed
pictures are encoded again. A new docs screenshot needs its visible part listed in `scripts/share-card.ts`;
the command stops and names the picture when it is missing.

CI runs the same command with `--check`.

Never save a source smaller than the screen that shows it. A picture that is
stretched looks blurry at any quality.

### Link previews

Every public page has its own preview picture in `public/images/og/`. It is
drawn from the built page: the home hero, a changelog post's hero, a docs
page's title beside its own screenshot or code, or the title alone when the
page has nothing worth showing. After changing one of those,
build and draw the changed pictures again:

```sh
pnpm --filter @lynvo/app build
```

```sh
pnpm --filter @lynvo/app images:share
```

CI runs the same command with `--check`, because a shared link would otherwise
show an old title.

### Icons

`pnpm --filter @lynvo/app images:icons` renders the favicon and app icons from
`public/favicon.svg`. It also creates the PWA install screenshots in
`public/images/install/` from WebP images in `public/images/homepage/`. The
iPhone icon must stay opaque: iOS fills transparent parts with black, which
hides the mark.

## Update fonts

`pnpm --filter @lynvo/app fonts:subset` creates the small Inter files from the
npm package. `fonts:verify` compares pages drawn with the small files and with
the full font. It needs a running `pnpm dev:seed` and the matching
`LYNVO_SEED_ORIGIN`.

## Preview the production bundle

```sh
pnpm preview
```

The preview uses local bindings. It does not deploy or connect to production.
Production builds do not contain the `dev:no-auth` sign-in, so sign in with Google
or use the browser tests below.

## Test the production build in a browser

Install the test browser once, then build and test:

```sh
pnpm --filter @lynvo/app exec playwright install chromium-headless-shell
pnpm --filter @lynvo/app build
pnpm test:e2e
```

The tests serve the finished build with a temporary database and signed test
sessions. CI does not run them, and some problems appear only in the finished
build, so run them before opening a pull request and before tagging a release.

## Test without Google OAuth

Start the app with a fixed local development account when you need to test
without signing in through Google:

```sh
pnpm dev:no-auth
```

Every request is signed in as a fixed local development user and session
backed by local D1. The mode is not specific to the TV Bro layout: the account
can use any authenticated surface, including saving real URLs, running
extraction through the managed Plugin Server, and changing settings. Combine
it with the `TV Bro/1.0` user-agent prefix above to exercise the TV Bro
layout while signed in.

The mode does not disable cross-site checks, usage limits, Plugin Server limits, or
any other application behavior. The development launcher sets the local
`LYNVO_NO_AUTH` binding; production builds ignore the bypass. Each request
restores the fixed local user and session in D1, so this mode cannot test
signed-out behavior or the Google OAuth flow.

## Quality gates

Use targeted checks while iterating. Before handing off code changes, run all
repository gates from the root:

```sh
pnpm typecheck
pnpm check
pnpm test
pnpm build
pnpm audit:build
pnpm test:e2e
pnpm release:check
```

Run `pnpm lint:boundaries` after moving modules. It checks the app, managed
Plugin Server, protocol, and template with explicit source paths. A new
deep import must fail the check.

`pnpm check:styles` checks CSS tokens and declarations. `pnpm lint` runs
type-aware Oxlint and rejects code comments.

The name of a test file picks where it runs: `*.workerd.test.ts` in the Workers
runtime, `*.client.test.tsx` in a browser-like environment, and other
`*.test.ts` files in Node.js. Files in `tests/e2e/` run in a real browser.

`audit:build` prints the size of each page. Sizes are reported, not enforced. It
fails when the build contains local-only code, secrets, or the code highlighter
on a page that has no code.

Knip scans generated shadcn UI files for unused files while ignoring export
noise inside them. Resolve a finding in
vendored code by excluding it in configuration, never by editing the file.

Oxlint follows semver, but new rules arrive in minor versions, and warnings
fail by configuration. A dependency bump can therefore turn CI red with
findings the previous version could not see — treat that as stronger
analysis, not a broken upgrade, and fix the new findings in the bump PR.
Three surfaces Oxlint explicitly exempts from semver entirely are in use
here: JS plugins, type-aware linting, and nursery
rules if ever enabled; their behavior may change in any release.

For a docs-only change, check changed repository links and run the affected
in-app documentation tests. Do not deploy as a verification step.
