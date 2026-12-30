# Architecture

Lynvo is a React app served as static files, with a Cloudflare Worker for its
API. The Worker owns sign-in, Saved links, extraction and artwork. A service
binding connects it to the Lynvo-managed Plugin Server.

```text
┌──────────────────────────────────────────────────────┐
│ Browser                                              │
│ TanStack Router app, prerendered pages, in-app docs  │
└──────────────────────┬───────────────────────────────┘
                       │ same-origin HTTPS and WebSocket
┌──────────────────────▼───────────────────────────────┐
│ apps/lynvo/workers                                   │
│ Hono router (index.ts)                               │
└───────┬──────────────────┬──────────────────┬────────┘
        │                  │                  │ service binding
┌───────▼───────┐ ┌────────▼─────────┐ ┌──────▼─────────────────┐
│ D1            │ │ UserRealtimeRoom │ │ apps/lynvo-plugin-server│
│ users,        │ │ one per account: │ │ protocol runtime,       │
│ sessions,     │ │ library, plugins,│ │ source Plugins,         │
│ erasures      │ │ usage, sockets   │ │ artwork cache           │
└───────────────┘ └──────────────────┘ └─────────────────────────┘
```

## Pages

`apps/lynvo/scripts/build.ts` builds the app and then
`apps/lynvo/scripts/prerender.ts` writes every public page as a finished HTML
file. The library and settings pages are written as an empty layout. Cloudflare
serves these files without running the Worker. The Worker runs only for
`/api/*` and `/healthz`.

Redirects are in `apps/lynvo/public/_redirects`, and response headers are in
`apps/lynvo/public/_headers`.

The build targets current browsers. `apps/lynvo/public/init.js` runs before the
app and loads the small set of missing browser features for old TV Bro
versions, so other browsers download nothing for them. For a signed-in visitor
it also asks for the session and the Saved links straight away when the browser
has no saved copy, so those answers arrive while the app is still loading.

## Loading and caching

- The browser keeps the library in IndexedDB. The Save page shows that copy at
  once and then asks the server only for what changed.
- The Saved-link list holds a small card for each link: its title, artwork and
  file count. The files inside a link are loaded when it is opened, and ahead of
  time when the pointer or focus reaches it.
- Long lists draw only the part near the screen.
- Settings data lives in
  [`resource.ts`](../../apps/lynvo/app/lib/resource.ts). A page shows the last
  data for the tab at once and refreshes it in the background. A change on
  another device marks the matching data as outdated.
- Header, settings and previous/next links load their page before the click,
  unless the browser asks to save data.

## Account data

Each account has one `UserRealtimeRoom` Durable Object. It owns the account's
Saved links, settings, Plugin Servers, encrypted Plugin credentials, usage and
open connections. A single object handles every change to an account, so there
are no write conflicts to resolve.

D1 keeps what must be found without knowing the account: users, sessions,
device codes, accounts waiting to be erased, and when each Custom Plugin Server
is due for a refresh.

The first request from an account that still has its data in D1 copies it into
the Durable Object. The D1 tables stay in place until a later release removes
them.

## Saved-link synchronization

1. The browser creates an `operationId`, shows the change at once, and sends it
   to the Worker.
2. The Durable Object applies the change and records the `operationId` in one
   transaction. A repeated request returns the first result.
3. The account's version number goes up by one.
4. Every connected browser gets the change with the version it follows. A
   browser that missed changes gets them when it connects, or loads a full copy
   when they are too old or too large to send.

A Saved link's card and its files are stored in separate tables in
[`link-storage.ts`](../../apps/lynvo/workers/link-storage.ts), so opening one
item writes one small row. The account has one limit for all of its links
together, counted by database triggers in
[`library-storage.ts`](../../apps/lynvo/workers/library-storage.ts).

Saved links use server-assigned IDs. A URL is a value inside a Saved link, not
its identity.

The browser side is in
[`links-store.ts`](../../apps/lynvo/app/features/links/use-links/links-store.ts).
The server side is in [`library.ts`](../../apps/lynvo/workers/library.ts) and
[`user-account-do.ts`](../../apps/lynvo/workers/user-account-do.ts).

## Authentication and secrets

Sign-in uses Google only. Sessions, cross-site checks and credential storage are
described in [ADR 0002](../adr/0002-security-and-session-model.md). Browser code
never receives a Plugin Server API key.

A TV signs in with a short code. `DevicePairingRoom` holds one code and tells
the TV when another signed-in device approves it.

## Extraction

The Worker picks a Plugin Server from its manifest and sends it the link. The
Plugin Server returns normalized Media Nodes through the contract in
[`packages/plugin-server-protocol/docs/spec.md`](../../packages/plugin-server-protocol/docs/spec.md).
The first page of a folder is shown as soon as it arrives.

A Plugin Server owns everything specific to a Source. Lynvo owns routing,
validation, Saved links, selection, opened markers and the handoff to the
player. Lynvo never streams the media.

A Saved link that is still waiting is retried by an alarm in the account's
Durable Object. See [`link-runner.ts`](../../apps/lynvo/workers/link-runner.ts).

Artwork is described in [Media artwork](media-artwork.md).

## Logs

Each request writes one JSON record with everything known about it. Lynvo keeps all
errors and slow requests and samples the rest with
`LOG_SAMPLE_RATE`. The helper is
`@dg02002/lynvo-plugin-server-protocol/wide-event`. It is not exported from the
package root, so browser code cannot include it by mistake.

In a terminal, the dev servers show these records as short lines through
`createDevLogger` from the package's `./dev-logs` entry point.

## Cloudflare resources

`apps/lynvo/cloudflare.config.ts` and
`apps/lynvo-plugin-server/cloudflare.config.ts` define the bindings, scheduled
work and Durable Objects. Read them instead of copying the list here. Limits and
quotas are defined in the code that enforces them.

## Code map

- `apps/lynvo/app/`: the browser app, feature modules and in-app docs.
- `apps/lynvo/shared/`: contracts and helpers used by the browser and the
  Worker.
- `apps/lynvo/workers/`: the Worker, Durable Objects and scheduled work.
- `apps/lynvo-plugin-server/src/`: protocol routes, usage limits and Source
  adapters.
- `packages/plugin-server-protocol/`: public contract, runtime helpers and
  protocol docs.
- `packages/create-lynvo-plugin-server/`: standalone generator and template.

When the code disagrees with this overview, check the code first and update this
document in the same change.

## Loading the Library

The production Save shell includes the styles for the link field and preview.
The browser downloads the full stylesheet in parallel and applies it after
the shell. Keep the preview and loading layouts aligned with the live rows
at phone and desktop widths. When the shape of a folder is unknown, show a
loading message until its entries arrive.

On constrained connections, Lynvo limits artwork sizes and parallel lookups
and skips speculative folder requests. Data Saver, a 3G or slower estimate,
a downlink of at most 2 Mbps or a round trip of at least 300 ms triggers
this behavior. Browsers without connection estimates keep the default
behavior. The visual effects setting stays independent.

## Returning to the Library

The Library preview uses structured data so local storage cannot inject HTML
into the shell. Account, build and view checks prevent stale previews from
crossing sessions or layouts. Only a matching live Saved link can handle
an early press.

Distant rows can leave the DOM to bound memory. Keep focused and expanded
rows mounted. Find in page can only search mounted text.

## Offline shells and Android sharing

On app routes, library restoration and realtime sync take priority over
service worker installation. Public pages can register immediately. Static
asset routing uses a build-specific cache, so changes to the precache list
must rotate its name even when shell HTML stays the same.

Chrome sends an Android WebAPK share as a navigation with
`Sec-Fetch-Site: same-origin` (matching the app's `Origin`) or
`Sec-Fetch-Site: none`. Forwarding the POST through a worker can change those
headers and prevent direct saving. Only intercept the share when the browser
reports offline. A network without internet access can still report online.
