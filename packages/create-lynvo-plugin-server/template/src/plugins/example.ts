import type { ExtractSuccessResponse } from "@dg02002/lynvo-plugin-server-protocol"

export const extractExampleSource = (
  targetUrl: string
): ExtractSuccessResponse => ({
  pluginId: "example-source",
  nodes: [
    {
      kind: "playable",
      label: "Example playable item",
      url: targetUrl,
    },
  ],
})
