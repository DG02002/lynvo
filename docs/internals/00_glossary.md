# Glossary

Shared product vocabulary across Lynvo code, UI copy, tests, issues, and docs. Architecture and lifecycle constraints live in [architecture](./01_architecture.md).

## Links and playback

| Term                    | Meaning                                                                                                                                                                         | Avoid                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Saved link              | A saved source URL with its extracted Media Nodes, metadata, and opened markers. Syncs across signed-in sessions for one account without manual refresh.                        | card, history item, saved card, recent link |
| Library                 | The signed-in user's full set of Saved links.                                                                                                                                   | your list, Save page, media library         |
| List view               | A Library presentation showing each Saved link in a row.                                                                                                                        | —                                           |
| Gallery view            | A Library presentation grouping related Saved links with Artwork. A presentation choice, not a media catalogue.                                                                 | Hybrid view, artwork view                   |
| Artwork                 | Posters, season artwork, and episode stills shown for Saved links. Use "Change artwork" for the user action.                                                                    | —                                           |
| Season / Episode        | TV groupings; a Season contains Episodes.                                                                                                                                       | —                                           |
| TMDB                    | Third-party source for title metadata and Artwork (TVmaze is fallback only when TMDB lacks an episode still).                                                                   | —                                           |
| Device picker           | Remote Play control for choosing a connected device.                                                                                                                            | —                                           |
| Save intent             | Request to add a Source as a Saved link before Lynvo knows whether Extraction finishes immediately or needs link selection.                                                     | save request, background task               |
| Selected links          | Links chosen in the link-selection dialog and saved as part of a Saved link.                                                                                                    | —                                           |
| Opened marker           | Boolean marker set when an item is opened. Not a playback position or resume state.                                                                                             | resume state, playback position             |
| Playable link           | Final URL Lynvo sends to an external Android player.                                                                                                                            | —                                           |
| Resolvable link         | A link that must be resolved before Lynvo can send a final URL to an Android player. Internal compatibility fields (`resolvedMirrors`, `lazyItemUrl`) stay out of product copy. | mirror                                      |
| HTTP byte-range support | Partial request (`Range: bytes=0-0`) returning partial content. Lynvo verifies the response rather than trusting `Accept-Ranges` alone.                                         | —                                           |
| Remote Play             | Sending a Playable link from one signed-in browser session to another connected Lynvo session to open in its external Android player. Lynvo never streams media.                | —                                           |

## Plugins and extraction

| Term                         | Meaning                                                                                                                                                     | Avoid                                         |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Source                       | A website, service, or URL pattern supported by a Plugin.                                                                                                   | provider, Plugin Server                       |
| Plugin                       | A Source-specific implementation hosted by a Plugin Server.                                                                                                 | —                                             |
| Extraction                   | Converting a Source URL or unresolved item into normalized Media Nodes.                                                                                     | scraping (for the full Lynvo operation)       |
| Extraction queue             | Account-visible lifecycle of a Saved link whose Extraction is waiting, running, or failed. Part of the Saved link, not a separate item.                     | background task, extraction job               |
| Media Node                   | Normalized playable item, folder, group, or unresolved item returned by a Plugin Server.                                                                    | extracted link (for the protocol value)       |
| Playable item                | A Media Node with a final media URL Lynvo can send to an Android player.                                                                                    | —                                             |
| Folder                       | A Media Node containing child Media Nodes for browsing; may need another Extraction before children arrive.                                                 | —                                             |
| Group                        | Display-only Media Node grouping child Media Nodes without supplying a catalogue entry.                                                                     | —                                             |
| Unresolved item              | A Media Node carrying a Node identity that needs another Extraction before showing its result.                                                              | —                                             |
| Node identity                | `nodeUrl` and/or opaque `resourceId` a Plugin Server uses to resolve a Resolvable link on a later Extraction request.                                       | target URL (when value may be a `resourceId`) |
| Direct Media link            | URL already pointing to media, validated by the Direct Media Plugin on the Lynvo Plugin Server.                                                             | Core Direct Media flow, direct-link           |
| Plugin Server                | Deployed service running one or more Plugins and implementing the Plugin Server Protocol.                                                                   | —                                             |
| Custom Plugin Server         | A Plugin Server connected and managed by a Lynvo user.                                                                                                      | —                                             |
| Lynvo Plugin Server          | The managed Plugin Server operated by Lynvo for first-party Plugins (`apps/lynvo-plugin-server`).                                                           | —                                             |
| Lynvo Plugin Server binding  | Private Worker RPC connection (`LYNVO_PLUGIN_SERVER`) wired through `apps/lynvo/workers/managed-plugin-server.ts`.                                          | —                                             |
| Plugin Domain                | Normalized hostname assigned by a user to a Plugin.                                                                                                         | source domain, scraper domain                 |
| Plugin Credential            | AES-GCM encrypted, user-owned secret attached to one Plugin Domain and used only server-side during Extraction.                                             | saved password, link password                 |
| Proxy key                    | User-supplied token stored once per account and forwarded only to proxy-enabled Custom Plugin Servers declaring support for that provider.                  | proxy API key, proxy token                    |
| Managed extraction operation | Idempotent, leased allowance reservation for one Lynvo Plugin Extraction. Retries with the same operation ID do not double-charge; abandoned leases expire. | —                                             |
| Plugin Server Protocol       | Versioned contract (`protocolVersion: "2.0"`) every Plugin Server follows for manifests, usage, and Media Nodes.                                            | —                                             |

## Casing

- Use sentence case for UI elements.
- Capitalize product terms when they are named concepts, headings, labels, or definitions; use lowercase in descriptive running prose.
- Use standard forms for technical proper nouns (for example, "QR code", not "QR Code").
