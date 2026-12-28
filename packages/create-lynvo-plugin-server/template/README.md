# {{PROJECT_DISPLAY_NAME}}

A standalone Cloudflare Worker for a Lynvo-compatible Custom Plugin Server.

This generated project owns the source-specific matcher, extraction logic,
usage accounting, secrets, and deployment. Lynvo owns the protocol contract,
registration, credential storage, response validation, player selection, and
link launching.

## Start locally

Install dependencies, run the quality gates, and start the Worker:

```sh
pnpm install
pnpm check
pnpm test
pnpm build
pnpm dev
```

Register `http://localhost:8787` when Lynvo runs on the same machine. Use the
origin only, without `/manifest`. Lynvo permits local HTTP only for the exact
`localhost` hostname.

Leave the API key empty: a development Worker accepts requests to `localhost`
without one. To test with a key, copy `.dev.vars.example` to `.dev.vars` and set
`LYNVO_PLUGIN_SERVER_API_KEY`. Deployed Workers and tunnels always need the key.

To test with the deployed Lynvo app, set the key in `.dev.vars`, then run:

```sh
pnpm dev:tunnel
```

This builds the Worker and prints a temporary public HTTPS address. Add that
address and the key in Lynvo, and keep the command running while you test. Run it
again after changing code; the address changes each time. Anyone who has the
address can reach the Worker, so its key is always required.

To deploy, put the production `LYNVO_PLUGIN_SERVER_API_KEY` in
`.dev.vars.production`, then run:

```sh
pnpm cf auth login
pnpm run deploy --secrets-file .dev.vars.production
```

Cloudflare keeps the secret, so later deployments need only `pnpm run deploy`.

Register the deployed Worker URL and the same bearer secret in Lynvo. Never
send the secret to a browser or commit a `.dev.vars` file.

## Optimize Plugin icons

Place PNG or WebP Plugin icons in `public/icons/sources/`. The `pnpm build` and
`pnpm run deploy` commands optimize them to WebP at up to 256 pixels per side. Run
`pnpm images:optimize` directly when you want to update the assets without a
deployment.

## Customize the example

Replace the example matcher in `src/index.ts` and the implementation in
`src/plugins/example.ts`. Keep every unresolved item resolvable by this same Worker.
Use the shared runtime for `/manifest`, `/verify`, `/usage`, and `/extract`
instead of copying protocol validation into local route handlers.

Keep `matchStrategy: "static"` when the Plugin has known hosts or matchers. A
Plugin that can only identify support through a bounded capability probe may
use `matchStrategy: "probe"`, an empty `hosts` array, and no `matchers`. Probe
Plugins run as routing fallbacks and must not use wildcard matchers.

## Protocol references

- [Protocol specification](https://github.com/DG02002/lynvo/blob/main/packages/plugin-server-protocol/docs/spec.md)
- [Plugin Server author guide](https://github.com/DG02002/lynvo/blob/main/packages/plugin-server-protocol/docs/author-guide.md)
- [Compatibility checklist](https://github.com/DG02002/lynvo/blob/main/packages/plugin-server-protocol/docs/compatibility-checklist.md)

The generated project uses `@dg02002/lynvo-plugin-server-protocol` version
`__LYNVO_PROTOCOL_VERSION__`. Lynvo accepts only the current protocol
version, so upgrade this package when Lynvo changes it.

## License

The initial template files use the MIT License. See [LICENSE](LICENSE). You may
choose different terms for your own Plugin Server after generation.
