# Architecture

Lynvo is a prerendered React SPA served as static assets on Cloudflare, backed by a Hono Worker for its API, D1 for cross-account lookup, and one Durable Object per account for state and realtime sync. A private service binding connects the app Worker to the managed Plugin Server.

```mermaid
flowchart TD
  subgraph Clients["Client Surfaces"]
    direction LR
    Web(["Desktop / Mobile Web"])
    PWA(["Android WebAPK (Share Target)"])
    TV(["Android TV (TV Bro)"])
    IDB[("IndexedDB Cache + SW")]
    Web --- IDB
    PWA --- IDB
    TV --- IDB
  end

  subgraph Edge["Cloudflare Edge"]
    direction TB
    Assets["Static Prerendered Assets (/ , /docs , /save shell)"]
    Worker["App Worker (apps/lynvo/workers/index.ts)"]
    D1[("D1 Global Index\nusers · sessions · device codes · erasures")]
    AccountDO[("UserRealtimeRoom DO\n1 per account (SQLite + WS)")]
    PairingDO{{"DevicePairingRoom DO\nshort-lived TV pairing"}}
    PluginWorker["Managed Plugin Server\n(apps/lynvo-plugin-server)"]
    UsageDO[("UsageLimiter DO")]
    ArtworkCache["ArtworkCache Entrypoint"]

    Worker --> D1
    Worker --> AccountDO
    Worker --> PairingDO
    AccountDO -->|"Worker RPC (LYNVO_PLUGIN_SERVER)"| PluginWorker
    PluginWorker --> UsageDO
    PluginWorker --> ArtworkCache
  end

  subgraph External["External Services"]
    direction LR
    CustomPS["Custom Plugin Servers (HTTPS)"]
    Sources["Source URLs & Media Servers"]
    TMDB["TMDB / TVmaze"]
  end

  Clients -->|"Static HTML & assets"| Assets
  Clients -->|"Same-origin HTTPS + /api/realtime WS"| Worker
  AccountDO -->|"Validated HTTPS"| CustomPS
  Worker -->|"Range: bytes=0-0 probe"| Sources
  PluginWorker --> Sources
  CustomPS --> Sources
  ArtworkCache --> TMDB
```

## Ownership boundaries

- **Browser SPA (`apps/lynvo/app/`):** Renders Library, Settings, Remote Play, and in-app docs. Talks only to Lynvo's same-origin API and never receives Plugin Server API keys or decrypted Plugin Credentials.
- **App Worker (`apps/lynvo/workers/`):** Owns auth, CSRF/origin checks, routing, Saved links, extraction orchestration, realtime sync, playback checks, and outbound SSRF guards.
- **Managed Plugin Server (`apps/lynvo-plugin-server/`):** Owns first-party Source adapters, managed usage accounting, and the shared artwork cache.
- **Public packages (`packages/plugin-server-protocol/`, `packages/create-lynvo-plugin-server/`):** Versioned wire contract (`"2.0"`), runtime helpers, validated-fetch utilities, and standalone Worker starter.

## Pages, startup, and caching

- `apps/lynvo/scripts/prerender.ts` writes public/docs routes as full HTML and app routes (`/save`, `/settings`, `/auth/*`) as empty shells. Cloudflare serves static files directly and runs the Worker only for `/api/*` and `/healthz` (`apps/lynvo/cloudflare.config.ts`).
- `apps/lynvo/public/init.js` runs before the app bundle: it loads minimal polyfills only for old TV Bro versions and starts preloading session + Saved links for signed-in visitors without a local copy.
- The production Save shell inlines link-bar and preview styles while the full stylesheet loads in parallel—keep preview and loading row geometry aligned with live rows at phone and desktop widths.
- The Library preview in local storage holds structured data (never HTML), gated by account, build, and view checks so stale previews never cross sessions or handle an early press for a different link.
- Distant list rows virtualize out of the DOM to bound memory; keep focused and expanded rows mounted because browser Find in page only searches mounted text.
- Constrained connections (Data Saver, `3g` or slower, downlink ≤ 2 Mbps, or RTT ≥ 300 ms) cap artwork sizes/concurrency and skip speculative folder prefetches, independent of the reduced visual effects setting.

## Account state and optimistic sync

One `UserRealtimeRoom` Durable Object serializes every mutation for an account, eliminating concurrent write conflicts. D1 holds only data queried without knowing the account (users, sessions, device codes, pending erasures, Custom Plugin Server refresh schedule). Legacy D1 accounts migrate lazily into their Durable Object on first request or via the hourly cron.

Mutations carry a client-generated `operationId`, apply optimistically in the browser, and commit atomically in SQLite while incrementing `dataVersion`. Connected peers receive `sync.delta` broadcasts; retries return the original result, and peers that miss retained deltas fall back to a full `/api/data/links` reload.

- Card metadata and file trees live in separate SQLite tables (`link-storage.ts`) so marking one item opened writes one small row.
- Saved links use server-assigned IDs; the URL is a field on a Saved link, not identity.
- The per-account storage cap is enforced by SQLite triggers (`library-storage.ts`).

## Offline shells, Android sharing, and docs code font

> [!IMPORTANT]
> `apps/lynvo/sw.js` intercepts `POST /api/share` **only** when `!navigator.onLine` (redirecting to `/save#share=...`). Forwarding an online share through a service worker can alter `Sec-Fetch-Site` or `Origin` and prevent direct saving. A network without internet access can still report `navigator.onLine === true`.

- On app routes, library restoration and realtime sync run before service worker registration; public pages register immediately. Static routes use a build-specific cache name, so any precache change must rotate the cache name even if HTML is unchanged.
- Code blocks under `/docs/*` and `/developer/*` are colored by the **Geist Mono Highlight** font (`837 KB`) with zero syntax-highlighting JS (`apps/lynvo/app/typeset.css`). Never preload the font or add it to `sw.js` precache—browsers fetch it only when a page contains a code block (`audit:build` enforces this).

See [glossary](./00_glossary.md), [security and auth](./02_security-and-auth.md), [extraction and Plugin Servers](./03_extraction-and-plugins.md), and [development](../operations/00_development.md).
