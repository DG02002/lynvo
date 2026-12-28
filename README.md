# Lynvo

Lynvo is a link library, not a media catalogue. Save supported source URLs,
extract playable links, and open them in Just (Video) Player, VLC for Android,
MPV, or MX Player on Android phones, tablets, and TV. Remote Play sends a
selected playable link from one signed-in browser session to another.

Lynvo does not stream or play media itself. It sends the selected URL to an
external player.

Lynvo now has 100 users.

## Use Lynvo

Open the [Lynvo website](https://lynvo.dg02002.workers.dev) and sign in with
Google. Read [why Lynvo exists](https://lynvo.dg02002.workers.dev/about) to
understand the problem Lynvo solves.

## Documentation

- [Product documentation](https://lynvo.dg02002.workers.dev/docs)
- [Lynvo help center](https://lynvo.dg02002.workers.dev/help-center)
- [Repository documentation](docs/README.md)
- [Plugin Server protocol](packages/plugin-server-protocol/README.md)
- [Security policy](SECURITY.md)
- [Report a bug or ask a question](https://github.com/DG02002/lynvo/issues/new/choose)

## Contributing

Use Node 26.15.1 and pnpm 12.31.0. Run `pnpm install`, then follow the
[local verification guide](docs/internals/development.md#quality-gates).

Building from source or thinking about a contribution? Read
[CONTRIBUTING.md](CONTRIBUTING.md) before reporting a bug or opening a PR.

## License

The Lynvo core project is licensed under the [GNU Affero General Public License
v3.0](LICENSE).

The [Plugin Server Protocol](packages/plugin-server-protocol/LICENSE) and
[`create-lynvo-plugin-server`](packages/create-lynvo-plugin-server/LICENSE)
packages are licensed separately under the MIT License.

Copyright © 2026 Lynvo.
