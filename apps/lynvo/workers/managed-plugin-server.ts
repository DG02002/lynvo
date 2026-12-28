import type {
  createProtocolError,
  DiscoverResponse,
  ExtractRequest,
  ExtractSuccessResponse,
  MediaNode,
  PluginServerManifest,
} from "@dg02002/lynvo-plugin-server-protocol"
import type {
  MediaArtworkRequest,
  MediaArtworkResult,
} from "@lynvo/lynvo-plugin-server/artwork-contracts"

interface ManagedPluginServer {
  readonly manifest: () => Promise<PluginServerManifest>
  readonly discover: (url: string) => Promise<DiscoverResponse>
  readonly extract: (
    request: ExtractRequest,
    requestId: string,
    shareFirstPages?: (nodes: ReadonlyArray<MediaNode>) => void
  ) => Promise<ExtractSuccessResponse | ReturnType<typeof createProtocolError>>
  readonly findArtwork: (
    requests: ReadonlyArray<MediaArtworkRequest>
  ) => Promise<ReadonlyArray<MediaArtworkResult>>
}

export const getManagedPluginServer = (
  env: Pick<Env, "LYNVO_PLUGIN_SERVER">
): ManagedPluginServer =>
  env.LYNVO_PLUGIN_SERVER as Fetcher & ManagedPluginServer
