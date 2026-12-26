interface SeedPluginServer {
  readonly url: string
  readonly displayName: string
  readonly enabled: boolean
  readonly proxyEnabled: boolean
}

export const PRIMARY_SEED_PLUGIN_SERVER: SeedPluginServer = {
  url: "http://localhost:8788",
  displayName: "Media Index",
  enabled: true,
  proxyEnabled: true,
}

export const SEED_PLUGIN_SERVERS: ReadonlyArray<SeedPluginServer> = [
  PRIMARY_SEED_PLUGIN_SERVER,
  {
    url: "http://localhost:8789",
    displayName: "Home Drive Index",
    enabled: true,
    proxyEnabled: false,
  },
  {
    url: "http://localhost:8790",
    displayName: "Archive Index",
    enabled: false,
    proxyEnabled: false,
  },
]
