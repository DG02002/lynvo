# Lynvo docs

## Using Lynvo

User-facing guides live in the app itself (MDX under `apps/lynvo/app/features/site/docs/`):

- [Start guide](https://lynvo.dg02002.workers.dev/docs/start-guide) · [Saving links](https://lynvo.dg02002.workers.dev/docs/saving-links) · [Opening links](https://lynvo.dg02002.workers.dev/docs/opening-links) · [Android TV](https://lynvo.dg02002.workers.dev/docs/android-tv) · [Remote Play](https://lynvo.dg02002.workers.dev/docs/remote-play)
- [Plugin Server developer guide](https://lynvo.dg02002.workers.dev/developer) · [Help center](https://lynvo.dg02002.workers.dev/help-center)

---

## Working on Lynvo

Start with [development](./operations/00_development.md), [CONTRIBUTING.md](../CONTRIBUTING.md), [AGENTS.md](../AGENTS.md), and [SECURITY.md](../SECURITY.md).

Code and lint configs are the source of truth for implementation details. Internal docs record only architectural decisions, trust boundaries, and traps the code alone cannot explain.

### Internals (in reading order)

- [00 · Glossary](./internals/00_glossary.md)
- [01 · Architecture](./internals/01_architecture.md)
- [02 · Security and auth](./internals/02_security-and-auth.md)
- [03 · Extraction and Plugin Servers](./internals/03_extraction-and-plugins.md)
- [04 · TV Bro UI](./internals/04_tv-bro-ui.md)
- [05 · Media artwork](./internals/05_media-artwork.md)
- [06 · Testing](./internals/06_testing.md)

### Runbooks

- [00 · Development and local builds](./operations/00_development.md)
- [01 · Release and deployment](./operations/01_release.md)
- [02 · Observability and failure debugging](./operations/02_observability.md)

### GitHub templates

- [Pull request template](../.github/pull_request_template.md)
- [Issue forms](../.github/ISSUE_TEMPLATE/)
- [Managed labels](../.github/labels.json)
