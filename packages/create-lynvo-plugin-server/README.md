# create-lynvo-plugin-server

Scaffold a standalone Cloudflare Worker implementing Lynvo Plugin Server Protocol v2 (`"2.0"`):

```sh
pnpm create lynvo-plugin-server@latest my-plugin-server
```

The generated project is a Worker-first Hono template backed by the published `@dg02002/lynvo-plugin-server-protocol` package, with no dependency on the Lynvo app or a local monorepo checkout.

## Options

- `--skip-install` / `--no-install` — generate files without installing dependencies
- `--force` — allow overwriting files in a non-empty directory
- `--help` — print usage

## What is included

- Hono routes wired through `createPluginServerRuntime` (`/manifest`, `/verify`, `/usage`, `/extract`)
- Cloudflare Worker configuration (`cloudflare.config.ts`)
- Example Plugin and Source extractor
- Plugin icon optimization script (`pnpm images:optimize`)
- Contract tests covering manifest, auth, usage, and extraction
- Blank `.dev.vars.example` with no embedded secrets

The protocol package owns the wire contract; your generated project owns Source matching, extraction, usage accounting, secrets, and deployment.

## Documentation

- [Protocol specification](https://github.com/DG02002/lynvo/blob/main/packages/plugin-server-protocol/docs/spec.md)
- [Plugin Server author guide](https://github.com/DG02002/lynvo/blob/main/packages/plugin-server-protocol/docs/author-guide.md)
- [Compatibility checklist](https://github.com/DG02002/lynvo/blob/main/packages/plugin-server-protocol/docs/compatibility-checklist.md)

## License

Licensed under the [MIT License](LICENSE). The initial generated template uses the same license; change it if your Plugin Server uses different terms.
