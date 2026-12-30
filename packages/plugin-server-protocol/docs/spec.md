# Lynvo Plugin Server Protocol 2.0

A Plugin Server turns a source URL into items that Lynvo can show and play.
Lynvo calls it over HTTPS with JSON, always from the Lynvo server and never from
the browser.

This file is the complete contract. The
[author guide](author-guide.md) explains how to build a server that follows it.

## Endpoints

| Method | Route       | Authentication | Purpose                                     |
| ------ | ----------- | -------------- | ------------------------------------------- |
| `GET`  | `/manifest` | None           | Names the server and lists its Plugins      |
| `POST` | `/verify`   | Bearer         | Confirms the API key                        |
| `GET`  | `/usage`    | Bearer         | Reports the limits that the server enforces |
| `POST` | `/extract`  | Bearer         | Resolves a source URL or unresolved item    |

Bearer endpoints read `Authorization: Bearer <apiKey>`. They refuse request
bodies over 64 KiB and answer with `Cache-Control: no-store`.

Lynvo sends an `x-operation-id` header with each extraction. The id stays the
same when Lynvo retries, so charge an operation only once.

## Rules

- Lynvo picks the server from the saved manifest. It does not send a URL to a
  server only to ask whether that server supports it.
- A saved link stays with the server that opened it. Refreshing the link and
  opening its unresolved items use the same server.
- A server must be able to resolve every unresolved item it returns.
- Lynvo ignores fields it does not know. Do not rely on them.
- Lynvo owns the interface, opened markers, selected links, and saved links. A
  server returns data only.
- API keys, passwords, and proxy tokens must never appear in a manifest, URL,
  response, or log.

## Manifest

`GET /manifest`

```json
{
  "protocolVersion": "2.0",
  "pluginServerId": "com.example.plugin-server",
  "displayName": "Example Plugin Server",
  "homepage": "https://example.com",
  "features": { "basicAuth": true },
  "proxyProvider": "scrape-do",
  "plugins": [
    {
      "id": "source-alpha",
      "displayName": "Source Alpha",
      "description": "Opens files and folders from Source Alpha.",
      "homepage": "https://source-alpha.example",
      "iconUrl": "https://plugins.example.com/icons/source-alpha.webp",
      "status": "active",
      "version": "1.0.0",
      "matchers": [
        {
          "hosts": ["source-alpha.example"],
          "hostPatterns": ["*.source-alpha.example"],
          "pathPatterns": ["/file/**"]
        }
      ]
    }
  ]
}
```

| Field                | Required | Rule                                                                   |
| -------------------- | -------- | ---------------------------------------------------------------------- |
| `protocolVersion`    | Yes      | Exactly `"2.0"`. Lynvo rejects every other version.                    |
| `pluginServerId`     | Yes      | Stable id with a namespace, such as `com.example.plugin-server`        |
| `displayName`        | Yes      | Name shown in Lynvo                                                    |
| `plugins`            | Yes      | At least one Plugin, each with its own id                              |
| `homepage`           | No       | HTTPS URL                                                              |
| `features.basicAuth` | No       | Set to `true` when Lynvo may send HTTP Basic Auth credentials          |
| `proxyProvider`      | No       | `"scrape-do"` when the server can use the person's own Scrape.do token |

### Plugins

| Field              | Required | Rule                                                                       |
| ------------------ | -------- | -------------------------------------------------------------------------- |
| `id`               | Yes      | Stable id, unique in this manifest                                         |
| `displayName`      | Yes      | Name shown in Lynvo                                                        |
| `status`           | Yes      | `active`, `maintenance`, `degraded`, or `down`                             |
| `version`          | Yes      | Version of your Plugin, not of the source website                          |
| `matchers`         | Yes      | URLs that the Plugin handles; left out only for a `probe` Plugin           |
| `matchStrategy`    | No       | `static` (default) or `probe`                                              |
| `description`      | No       | One sentence about what the Plugin opens                                   |
| `homepage`         | No       | HTTPS URL                                                                  |
| `iconUrl`          | No       | HTTPS WebP, PNG, or SVG file. Lynvo shows its own icon when it is missing. |
| `usageMultiplier`  | No       | Positive integer: how many units of your limit one extraction can use      |
| `proxyCreditUsage` | No       | Sentence that describes how the Plugin uses proxy credits                  |
| `credential`       | No       | Credential that the source needs; see below                                |

Lynvo does not send URLs to a Plugin whose status is `down`.

A matcher has these fields:

| Field          | Required | Rule                                           |
| -------------- | -------- | ---------------------------------------------- |
| `hosts`        | Yes      | Exact host names; may be empty with a pattern  |
| `hostPatterns` | No       | Host names with `*` as a wildcard              |
| `pathPatterns` | No       | Paths with `*` and `**`; defaults to `["/**"]` |
| `schemes`      | No       | Defaults to `["https"]`                        |

A `probe` Plugin cannot tell from the URL whether it can open a link, so it has
no `matchers`. Lynvo uses it only when the person assigned the domain to it.

`credential` has `kind` (`domain-password` or `http-basic`), `scope`
(`domain`), and `required`. It says what the source needs and never contains the
credential.

## Verify

`POST /verify` has an empty body. A valid key gets:

```json
{ "ok": true }
```

## Usage

`GET /usage`

```json
{
  "metrics": [
    {
      "id": "operations",
      "label": "Operations",
      "used": 7,
      "limit": 100,
      "unit": "operations",
      "period": "daily",
      "resetsAt": "2026-07-20T00:00:00.000Z"
    }
  ]
}
```

Return at least one metric. Each needs a unique `id`, a positive `limit`, `used`
between zero and the limit, a `period` of `daily` or `monthly`, and an ISO 8601
`resetsAt`. Add `pluginId` when the metric belongs to one Plugin. Enforce the
limits that you report, and answer `RATE_LIMITED` when one is used up.

## Extract request

`POST /extract` starts from a source URL:

```json
{
  "input": {
    "kind": "source",
    "sourceUrl": "https://source-alpha.example/file/1"
  }
}
```

It also resolves an item that the same server returned earlier:

```json
{
  "input": {
    "kind": "node",
    "nodeUrl": "https://source-alpha.example/server/1",
    "resourceId": "server-1"
  }
}
```

A `node` input has `nodeUrl`, `resourceId`, or both. Lynvo does not send the
original source URL with it.

| Optional field | Meaning                                                                                         |
| -------------- | ----------------------------------------------------------------------------------------------- |
| `pluginId`     | The Plugin that must handle the request                                                         |
| `password`     | Password for the source                                                                         |
| `basicAuth`    | `username` and `password` for the source, only sent when the server or its Plugin declares it   |
| `proxy`        | `provider` and `token` of the person's own proxy account; use it instead of your shared credits |

Lynvo removes credentials from a URL before it sends the URL.

## Extract response

```json
{
  "pluginId": "source-alpha",
  "pageTitle": "Example Show",
  "audio": "Hindi, English",
  "nodes": [
    {
      "kind": "group",
      "id": "season-1",
      "label": "Season 1",
      "children": [
        {
          "kind": "resolvable",
          "id": "episode-1",
          "label": "Episode 1",
          "nodeUrl": "https://source-alpha.example/server/1",
          "resolutionKind": "mirrors",
          "size": "1.4 GB"
        }
      ]
    }
  ]
}
```

| Field          | Required | Meaning                                                             |
| -------------- | -------- | ------------------------------------------------------------------- |
| `nodes`        | Yes      | Items in the order Lynvo should show them                           |
| `pluginId`     | No       | The Plugin that produced the answer                                 |
| `pageTitle`    | No       | Title of the page or file                                           |
| `audio`        | No       | Audio languages                                                     |
| `isIncomplete` | No       | `true` when the folder was too large to read to the end             |
| `pending`      | No       | The source needs more time; see [Pending answers](#pending-answers) |

Names, icons, and versions come from the manifest, so a response does not repeat
them.

## Nodes

Every node has a `label` and may have an `id`, `badge`, `size`, and
`sourceName`. Give each node a stable `id`.

| Kind         | Product item    | Own fields                                             |
| ------------ | --------------- | ------------------------------------------------------ |
| `playable`   | Playable item   | `url`, `status`, `rangeRequest`, `expiry`, `autoPick`  |
| `resolvable` | Unresolved item | `nodeUrl`, `resourceId`, or both, and `resolutionKind` |
| `group`      | Group or folder | `children`, `selectable`                               |
| `page`       | Web page        | `url`                                                  |

When a `page` node is the page that hosts the file, set `label` and `sourceName`
to the same host name. Lynvo then offers it as **Copy _sourceName_ link**. When
one host led to another, return a `page` node for each.

### Playable

A final URL that a player can open.

```json
{
  "kind": "playable",
  "id": "fast-server",
  "label": "Fast server",
  "url": "https://cdn.example.com/film.mkv",
  "status": "up",
  "rangeRequest": "supported",
  "expiry": 1798761600000,
  "autoPick": 1
}
```

- `status`: `up`, `down`, or `unknown`. Report `down` when the URL failed or
  returned a web page.
- `rangeRequest`: `supported` when `Range: bytes=0-0` returned `206`,
  `unsupported` when it returned `200`, otherwise `unknown`.
- `expiry`: Unix time in milliseconds when the URL stops working. Lynvo resolves
  the item again after that time.
- `autoPick`: order in which Lynvo tries servers for the same file, lowest
  first. Lynvo tries nodes without it last. Use it only when every node in the list plays the same file. Lynvo asks each
  server for one byte and tries at most 10 servers, so list a server even when
  you cannot tell whether it works.

### Resolvable

Something that needs another `/extract` request. Set `resolutionKind` to
`folder` when it leads to folder contents and to `mirrors` when it leads to
servers for one file. Lynvo treats a missing value as `mirrors`.

### Group

Children that are already known. With `"selectable": true` the person can save
the whole group as a folder.

### Page

A web page that a person has to open, such as a server that needs a click or a
login. Lynvo offers its URL for copying and never sends it to a player.

```json
{
  "kind": "page",
  "id": "telegram",
  "label": "Get file in Telegram",
  "url": "https://telegram.example/file/1"
}
```

## Pending answers

Return `pending` when the source needs time to prepare the file. Do not hold the
request open.

```json
{
  "nodes": [],
  "pending": { "retryAfterSeconds": 30, "resumeNodeId": "task-42" }
}
```

Lynvo asks again after `retryAfterSeconds`, up to 10 times. It sends
`resumeNodeId` back as the `resourceId` of a node input. Keep the wait under 300
seconds, and end with nodes or an error.

## Errors

```json
{
  "ok": false,
  "error": {
    "code": "RATE_LIMITED",
    "message": "Daily limit reached.",
    "retryAfterSeconds": 3600
  }
}
```

Lynvo reads the `code` before the HTTP status and shows its own text for known
codes. The `message` appears only in the issue report, so do not put secrets in
it. Send `retryAfterSeconds` and a `Retry-After` header when you know when to try
again.

### HTTP status mapping

| Code                    | HTTP |
| ----------------------- | ---- |
| `BAD_REQUEST`           | 400  |
| `UNSUPPORTED_URL`       | 400  |
| `UNSUPPORTED_TARGET`    | 400  |
| `AUTH_INVALID`          | 401  |
| `AUTH_REQUIRED`         | 401  |
| `PASSWORD_REQUIRED`     | 401  |
| `INVALID_PASSWORD`      | 401  |
| `NODE_EXPIRED`          | 410  |
| `SOURCE_NOT_FOUND`      | 404  |
| `SOURCE_QUOTA_EXCEEDED` | 429  |
| `SOURCE_DENIED`         | 403  |
| `SOURCE_UNAVAILABLE`    | 502  |
| `RATE_LIMITED`          | 429  |
| `TEMPORARY_FAILURE`     | 500  |
| `PERMANENT_FAILURE`     | 500  |
| `PROTOCOL_MISMATCH`     | 500  |

Use a `SOURCE_*` code when the source itself is the reason, so people know that
the problem is not in Lynvo or in your server.

## Registration and refresh

Lynvo reads `/manifest`, `/verify`, and `/usage` when a person adds a server, and
saves the server only when all three answers are valid. It reads them again every
6 hours, when the person selects Refresh, and when a saved manifest no longer
matches the protocol.
