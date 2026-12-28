# Release and deployment

GitHub Actions is the production deployment path. A push to `main` runs the
read-only verification job only. The production job enters the `production`
GitHub Environment only for a stable product tag after verification succeeds.

The deployment applies pending D1 migrations, deploys the managed Plugin
Server, deploys Lynvo, and checks that the expected release and its pages are
being served. There are no rollback jobs. Cloudflare refuses to roll a Worker
back past a Durable Object change, so a bad release is fixed with a new one.

## Version identities

The application and managed Plugin Server have independent semver versions in
their package manifests. The shared protocol package has its own version
because it is a published compatibility contract.

The production workflow appends the verified commit hash as build metadata to
each service version. Cloudflare also assigns an immutable Worker version ID.
Read the package manifests and generated release identity at release time;
do not hard-code current version numbers in this guide.

Increment a service's package version in the pull request when its public
behavior changes. Use patch versions for compatible fixes, minor versions for
compatible features, and major versions for incompatible behavior. Protocol
breaking changes require a new protocol version, and Lynvo accepts only that
version. Update every Plugin Server in the same release.

## Required one-time setup

Create a Cloudflare API token scoped to the Lynvo Cloudflare account with the
permissions required by Workers and D1. Do not use a global API key.

Create a GitHub Environment named `production` and add these environment
secrets:

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN`

Register the production Google OAuth callback:

```text
https://lynvo.dg02002.workers.dev/api/auth/callback/google
```

Keep Worker-only secrets in Cloudflare. The application Worker requires
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SIGNING_KEY`, and
`PLUGIN_CREDENTIAL_ENCRYPTION_KEY`. The managed Plugin Server requires
`TMDB_API_READ_ACCESS_TOKEN` and `PLUGIN_SERVER_AUTH_KEY`. Create
`SESSION_SIGNING_KEY` with `openssl rand -base64 32`. Changing it signs everyone
out. Never copy a secret into the repository or GitHub unless a workflow
genuinely needs its plaintext value.

Adding or changing a secret in the dashboard saves a new Worker version. The
next `cf deploy` in CI then stops, because the Worker was last changed outside
the repository. The production job passes `--force` for this reason: the
repository is the source of truth for configuration, and an upload keeps the
secrets of the newest version.

Protect `main`, require pull requests, and require the successful
`Verify / Repository verification` check before merging. Protect the stable
release tag pattern (`v*.*.*`) so only maintainers can create production
release tags. Configure an approver for the `production` Environment when a
manual release gate is needed. These GitHub settings are external to this
repository and must be checked in the GitHub UI.

## Normal production workflow

1. Create a focused branch and pull request.
2. Wait for `Verify` to pass on the pull request.
3. Merge the pull request into `main`.
4. Let the `Verify` workflow run on `main` and confirm the repository remains
   healthy. This does not deploy production.
5. Create and push a stable `vX.Y.Z` tag on the approved `main` commit.
6. Let the tag run the complete verification, apply migrations, and deploy
   both Workers.
7. Check the release identity endpoint, homepage health check, and generated
   GitHub Release.

Do not deploy from a laptop during ordinary development. A local deployment
can bypass the verified commit and the coordinated Worker order.

The product release workflow is [`verify.yml`](../../.github/workflows/verify.yml).
It verifies `main` pushes and stable product tags. A stable tag deploys both
Workers and creates the GitHub Release after deployment succeeds. The release
note categories are configured in [`.github/release.yml`](../../.github/release.yml).

## Worker deployment order

The production job uses this order:

1. verify that the stable release tag points to a commit on `main`
2. verify the production configuration and release identity
3. download the artifacts built from the verified commit
4. apply pending D1 migrations remotely
5. deploy `lynvo-plugin-server`
6. deploy `lynvo`
7. verify the expected commit, service version, deployment ID, and pages
8. create the GitHub Release after the deployment health checks pass

Preserve this order when changing the workflow. Lynvo must not serve code that
expects a migration or Plugin Server change that has not landed yet.

## GitHub product releases

Production deploys happen for stable product tags, not for every verified
merge to `main`.

Use a `vX.Y.Z` tag for a Lynvo product release. This tag is the coordinated
deployment milestone and does not need to match either service manifest
version. The tag workflow verifies that the tagged commit is already on
`main`, deploys the managed Plugin Server and Lynvo from that exact commit,
and creates a GitHub Release only after the deployment health checks pass. The
release starts with the independent Lynvo and managed Plugin Server service
versions, then uses the category rules in
[`.github/release.yml`](../../.github/release.yml) for generated change notes.

The release step retries three times and treats an existing release as
successful. If the Workers deploy successfully but GitHub Release creation
still fails, the Workers remain deployed. Rerun the tag workflow or create the
release manually; do not roll back the Workers for a release-metadata failure.

There are no scheduled or nightly product releases. Verified `main` commits
remain candidates for release until a maintainer creates a stable product tag.

The generated release notes are not a committed `CHANGELOG.md` and are not the
in-app changelog. The protocol package keeps its own hand-maintained changelog
because that file ships in the npm package.

## First release of the new account storage

This release moves account data from D1 into Durable Objects and signs everyone
out once. Before it:

1. Set `SESSION_SIGNING_KEY` on `lynvo` and `TMDB_API_READ_ACCESS_TOKEN` on
   `lynvo-plugin-server`.
2. Publish `@dg02002/lynvo-plugin-server-protocol` 0.3.0, then remove the local
   `link:` override from `first10-plugin-server/pnpm-workspace.yaml`.
3. Deploy in this order: `lynvo-plugin-server`, `first10-plugin-server`,
   `lynvo`.

After it, delete the unused `MANAGED_PLUGIN_SERVER_API_KEY` secret from `lynvo`.
The application now calls the managed Plugin Server through its service binding.

Accounts are copied when they are first used. Keep the old D1 tables until a
later release confirms that every account has moved.

## D1 and Durable Object changes

Schema changes are SQL files under `apps/lynvo/migrations/`. CI applies them
with `cf d1 migrations apply` before promoting a new Worker
version.

Use an expand-and-contract migration:

1. Add new tables or columns while the current Worker still works.
2. Deploy code that reads and writes the new shape.
3. Remove compatibility code only after no active Worker version needs it.

Test destructive or unusually large migrations against a scratch database and
take a recoverable database backup first. Use the Cloudflare D1 recovery tools
to restore data.

Durable Object class changes are deployment changes. Keep the entries for deleted
classes in `cloudflare.config.ts` and review class additions, deletions, and state assumptions with the
same care as a schema migration.

## Cloudflare deployment strategy

The Workers in this repository use Durable Objects, so do not introduce a
gradual deployment or preview strategy without a compatibility plan for D1,
Durable Object state, and Worker protocols.

Runtime caching is not a general coordination mechanism. Add caching endpoint
by endpoint with an explicit key, ownership, and invalidation rule. Do not use
the Cache API as durable application state.

## Cloudflare production deployment

GitHub Actions is the only production deployment path for the managed Lynvo
and managed Plugin Server Workers. Do not connect these directories to
Cloudflare Workers Builds with an automatic production deploy command. That
would bypass stable-tag gating, verified release artifacts, D1 migration
ordering, and release checks.

Keep the Workers as separate build targets even though they share one
repository. If a Cloudflare build project is used for a non-production
preview, include `packages/plugin-server-protocol/**`, the root lockfile, and
workspace configuration in its watch paths. Protocol or dependency changes
can affect either Worker.

For local validation, use the repository checks and `pnpm build`, which does not
deploy. The managed Plugin Server's `pnpm run deploy` script requires explicit
`SERVICE_VERSION` and `COMMIT_HASH` values; ordinary production releases must
still go through the tag workflow above.

The workspace intentionally uses pnpm recursive scripts instead of Turborepo.
Add a task orchestrator only after measured build times justify its caching and
additional configuration.

## Published package releases

Package publication is independent from product deployment. Use these tags:

- `protocol-vX.Y.Z` for `@dg02002/lynvo-plugin-server-protocol`
- `creator-vX.Y.Z` for `create-lynvo-plugin-server`

The tag version must match the selected package manifest and must already be
on `main`. `publish-npm.yml` rebuilds and checks the workspace, packs the
selected package, verifies its checksum, and publishes through npm trusted
publishing with provenance in the `npm` GitHub Environment. It then creates a
package-specific GitHub Release.

Publish the protocol package before a creator release. Generated projects use
the published protocol package rather than a local workspace path.
