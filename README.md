<p align="center">
  <a href="https://lynvo.dg02002.workers.dev">
    <img src="./apps/lynvo/public/favicon.svg" width="80" height="80" alt="Lynvo logo" />
  </a>
</p>

<h1 align="center">Lynvo</h1>

<p align="center">Save it here. Open it in an Android player.</p>

<p align="center">
  <a href="https://lynvo.dg02002.workers.dev"><strong>Open Lynvo</strong></a> ·
  <a href="https://lynvo.dg02002.workers.dev/docs">Docs</a> ·
  <a href="https://lynvo.dg02002.workers.dev/developer">Plugin Servers</a> ·
  <a href="https://lynvo.dg02002.workers.dev/help-center">Help Center</a> ·
  <a href="./docs/README.md">Repo Docs</a>
</p>

<p align="center">
  <a href="https://lynvo.dg02002.workers.dev">
    <img src="./docs/images/hero.webp" width="100%" alt="Lynvo homepage showing Save it here. Open it in an Android player. above the Library link bar and Recent posters" />
  </a>
</p>

Lynvo is a link library for saving supported video URLs, extracting their playable links, and opening them in external Android players. Save a link on your phone or computer, then open it on Android TV without typing a long URL with a remote.

It works with Just (Video) Player, VLC for Android, MPV, and MX Player. Built-in plugins support Direct Media, Google Drive public files, Bhadoo Google Drive Index, and OneDrive Index—and you can connect your own [Plugin Server](./packages/plugin-server-protocol/README.md) for any other source.

## What you get

- **A link library, not a media catalogue.** Lynvo does not supply media or decide what belongs in your Library. You save the source URLs you choose, and Lynvo never hosts, proxies, or streams video.
- **Built for the player handoff.** Click a file and Lynvo checks its servers, picks the first working one, and hands the URL straight to Just (Video) Player, VLC, MPV, or MX Player.
- **Phone, desktop, and Android TV.** One account synced in real time across every signed-in browser. Pair Android TV with a short code and control playback over Remote Play.
- **Android share target.** Install Lynvo as a WebAPK from Chrome or Samsung Internet and share links straight into your Library from any Android app.
- **Fast on slow devices.** Prerendered shells, local IndexedDB library copies, bounded DOM virtualization, and a dedicated TV Bro D-pad profile.
- **Open Plugin Server protocol.** Source-specific logic lives outside the core in versioned HTTPS Workers. Scaffold your own in one command with `create-lynvo-plugin-server`.

## Start using Lynvo

### Web and Android phone

Open [lynvo.dg02002.workers.dev](https://lynvo.dg02002.workers.dev) and sign in with Google.

To add **Lynvo** to Android's share sheet, open Lynvo in **Google Chrome** or **Samsung Internet** and choose **Install app** (installs as a WebAPK).

### Android TV

Follow the [Android TV guide](https://lynvo.dg02002.workers.dev/docs/android-tv) to open Lynvo in TV Bro, pair your TV from a signed-in phone or computer, and open links in an Android player with a remote.

## "Wait, what are you selling me?"

Nothing. Lynvo was built to solve a real annoyance: getting a video link from a phone or laptop onto an Android TV player without fighting a TV remote or installing a bloated catalogue app.

Core Lynvo is AGPL-3.0, and the Plugin Server Protocol and starter packages are MIT. Everything needed to inspect how it works or build your own Plugin Server is right here.

## Build a Custom Plugin Server

Want to support your own source? Scaffold a standalone Cloudflare Worker implementing Plugin Server Protocol v2 (`"2.0"`):

```sh
pnpm create lynvo-plugin-server@latest my-plugin-server
```

Connect the deployed Worker URL and bearer key under **Settings → Plugins**. See the [developer guide](https://lynvo.dg02002.workers.dev/developer) and [protocol specification](./packages/plugin-server-protocol/docs/spec.md).

## Documentation

- [Start guide](https://lynvo.dg02002.workers.dev/docs/start-guide)
- [Saving links and Android share target](https://lynvo.dg02002.workers.dev/docs/saving-links)
- [Opening links and Android players](https://lynvo.dg02002.workers.dev/docs/opening-links)
- [Android TV](https://lynvo.dg02002.workers.dev/docs/android-tv) and [Remote Play](https://lynvo.dg02002.workers.dev/docs/remote-play)
- [Building a Custom Plugin Server](https://lynvo.dg02002.workers.dev/developer)
- [Security model and reporting](./SECURITY.md)

[All repo docs](./docs/README.md) has the full internals and operations index.

## Contributing

Review capacity is limited. Small, focused bug fixes are the most likely to be merged. Features and direction changes need an issue first.

- Read [CONTRIBUTING.md](./CONTRIBUTING.md) before reporting a bug or opening a pull request.
- Build from source with the [development runbook](./docs/operations/00_development.md#first-checkout). The [architecture overview](./docs/internals/01_architecture.md) explains how it works.
- Report bugs or propose changes in [Issues](https://github.com/DG02002/lynvo/issues/new/choose).

## License

The Lynvo core application is licensed under the [GNU Affero General Public License v3.0](./LICENSE).

The [Plugin Server Protocol](./packages/plugin-server-protocol/LICENSE) and [`create-lynvo-plugin-server`](./packages/create-lynvo-plugin-server/LICENSE) packages are licensed separately under the MIT License.

Copyright © 2026 Lynvo.
