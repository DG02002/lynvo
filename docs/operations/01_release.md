# Release and deployment

Production deploys run exclusively through [`.github/workflows/verify.yml`](../../.github/workflows/verify.yml). Pushes to `main` verify only; production deploys run only for a stable product tag (`vX.Y.Z`) pointing to a commit on `main`.

> [!CAUTION]
> There are **no rollback jobs**—Cloudflare refuses to roll a Worker back past a Durable Object class or storage change. Fix a bad release with a forward fix release. Never run `cf deploy` from a developer laptop.

```mermaid
flowchart LR
  subgraph Gate["1 · Verify & Tag Gate"]
    direction TB
    Tag(["Push vX.Y.Z tag on main"])
    Ancestry{"Tag commit\non origin/main?"}
    Checks["Static · Tests · Build\nRelease check · Template contract"]
    Tag --> Ancestry --> Checks
  end

  subgraph Rollout["2 · Ordered Production Rollout"]
    direction TB
    D1[("Apply D1 migrations")]
    PS["Deploy lynvo-plugin-server\n(--prebuilt --force)"]
    App["Deploy lynvo\n(--prebuilt --force, DO deferred)"]
    D1 --> PS --> App
  end

  subgraph Post["3 · Live Verification & Release"]
    direction TB
    Live{"Poll /api/version\n+ /, /save, /healthz"}
    GH(["Create GitHub Release"])
    Live --> GH
  end

  Checks -->|"Verified artifacts"| D1
  App --> Live
```

## Normal production release

1. Merge the verified PR into `main` and let `Verify` pass on `main`. Bump a service's `package.json` version in the PR when its public behavior changes.
2. Tag and push from `main`:

   ```sh
   git fetch origin
   git checkout main && git pull --ff-only origin main
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```

3. Watch `.github/workflows/verify.yml` complete `Deploy production` and confirm the generated GitHub Release. If GitHub Release creation fails after Workers deploy, rerun or create the release manually—do not roll back deployed Workers.

CI passes `--force` because editing secrets in the Cloudflare dashboard creates a newer Worker version outside Git; `--force` keeps the repository as the source of truth while preserving dashboard secrets.

## D1 and Durable Object migration traps

- **D1 migrations (`apps/lynvo/migrations/`):** Use expand-and-contract (add new schema → deploy code using it → drop old paths in a later release). Test destructive migrations against a scratch DB and take a backup first.
- **Durable Object classes:** Keep deleted class stubs (`exports.durableObject({ state: "deleted" })`) in `apps/lynvo/cloudflare.config.ts`. Treat DO SQLite storage changes with the same rigor as D1 migrations.
- **Protocol bumps:** Bump `PROTOCOL_VERSION` and update/deploy every Plugin Server together (`verify.yml` deploys `lynvo-plugin-server` before `lynvo`).

## One-time production setup

| Where                                     | Secret / setting                                          | Notes                                                                                             |
| ----------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| GitHub `production` environment           | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`           | Scoped Workers + D1 token; never a global API key                                                 |
| Google Cloud OAuth                        | Redirect URI                                              | `https://lynvo.dg02002.workers.dev/api/auth/callback/google`                                      |
| `lynvo` Worker (Cloudflare)               | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                | Production Google OAuth credentials                                                               |
| `lynvo` Worker (Cloudflare)               | `SESSION_SIGNING_KEY`, `PLUGIN_CREDENTIAL_ENCRYPTION_KEY` | Generate each with `openssl rand -base64 32`                                                      |
| `lynvo-plugin-server` Worker (Cloudflare) | `TMDB_API_READ_ACCESS_TOKEN`, `PLUGIN_SERVER_AUTH_KEY`    | Artwork API token and Plugin Server bearer key                                                    |
| GitHub repo rules                         | Branch & tag protection                                   | Require PRs + `Verify / Repository verification` on `main`; restrict `v*.*.*` tags to maintainers |
| Cloudflare Workers Builds                 | Git auto-deploys                                          | Keep disabled so all production deploys go through `verify.yml`                                   |

## Published npm packages

Public packages publish via [`.github/workflows/publish-npm.yml`](../../.github/workflows/publish-npm.yml) using npm OIDC trusted publishing (`--access public --provenance`) in the `npm` GitHub Environment:

- `protocol-vX.Y.Z` → `@dg02002/lynvo-plugin-server-protocol`
- `creator-vX.Y.Z` → `create-lynvo-plugin-server`

Both tags must match their package's `package.json` version and point to a commit on `main`. Always publish `protocol-vX.Y.Z` before `creator-vX.Y.Z`.
