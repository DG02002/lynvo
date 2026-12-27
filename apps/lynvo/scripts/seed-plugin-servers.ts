import type { PluginMetadata } from "@dg02002/lynvo-plugin-server-protocol"

export interface SeedPluginServer {
  readonly id: string
  readonly port: number
  readonly displayName: string
  readonly enabled: boolean
  readonly proxyEnabled: boolean
  readonly plugins: ReadonlyArray<PluginMetadata>
  readonly usage: {
    readonly label: string
    readonly used: number
    readonly limit: number
  }
}

export const seedPluginServerUrl = ({ port }: SeedPluginServer): string =>
  `http://localhost:${port}`

export const SEED_PLUGIN_SERVERS: ReadonlyArray<SeedPluginServer> = [
  {
    id: "dev.lynvo.seed.media-index",
    port: 8788,
    displayName: "Media Index",
    enabled: true,
    proxyEnabled: true,
    plugins: [
      {
        id: "film-shelf",
        displayName: "Film Shelf",
        description: "Lists films and their quality versions.",
        status: "active",
        version: "2.1.0",
        matchStrategy: "static",
        hosts: ["films.example.com"],
        proxyCreditUsage: "2 credits per Extraction.",
      },
      {
        id: "series-shelf",
        displayName: "Series Shelf",
        description: "Lists seasons with an item for every episode.",
        status: "active",
        version: "1.4.2",
        matchStrategy: "static",
        hosts: ["series.example.com"],
        proxyCreditUsage: "1 credit per Extraction.",
      },
      {
        id: "trailer-room",
        displayName: "Trailer Room",
        description: "Finds the trailers on a film page.",
        status: "maintenance",
        version: "0.9.0",
        matchStrategy: "static",
        hosts: ["trailers.example.com"],
      },
    ],
    usage: { label: "Extractions", used: 38, limit: 500 },
  },
  {
    id: "dev.lynvo.seed.home-drive-index",
    port: 8789,
    displayName: "Home Drive Index",
    enabled: true,
    proxyEnabled: false,
    plugins: [
      {
        id: "home-shares",
        displayName: "Home Shares",
        description: "Browses the shared folders on a home server.",
        status: "active",
        version: "3.0.1",
        matchStrategy: "static",
        hosts: ["home.example.com"],
        proxyCreditUsage: "1 credit per folder.",
        credential: { kind: "http-basic", scope: "domain", required: true },
      },
      {
        id: "family-videos",
        displayName: "Family Videos",
        description: "Opens the albums in a private video library.",
        status: "active",
        version: "1.1.0",
        matchStrategy: "static",
        hosts: ["videos.example.com"],
        credential: {
          kind: "domain-password",
          scope: "domain",
          required: false,
        },
      },
    ],
    usage: { label: "Folder requests", used: 12, limit: 200 },
  },
  {
    id: "dev.lynvo.seed.archive-index",
    port: 8790,
    displayName: "Archive Index",
    enabled: false,
    proxyEnabled: false,
    plugins: [
      {
        id: "classic-films",
        displayName: "Classic Films",
        description: "Lists restored films from a film archive.",
        status: "active",
        version: "1.0.3",
        matchStrategy: "static",
        hosts: ["classics.example.com"],
      },
      {
        id: "recorded-talks",
        displayName: "Recorded Talks",
        description: "Lists the talks recorded at an event.",
        status: "degraded",
        version: "1.2.0",
        matchStrategy: "static",
        hosts: ["talks.example.com"],
      },
    ],
    usage: { label: "Extractions", used: 0, limit: 100 },
  },
]
