import { describe, expect, it } from "vitest"

import { attachResolvedChildren } from "~/features/links/link-tree-metadata"
import type { ExtractedLink } from "~/features/links/types"

describe("attachResolvedChildren", () => {
  it("updates a nested node without mutating the source tree", () => {
    const source: Array<ExtractedLink> = [
      {
        id: "folder",
        url: "https://example.com/folder",
        label: "Folder",
        type: "folder" as const,
        mediaNodeKind: "resolvable",
        children: [
          {
            id: "playable-item",
            url: "https://example.com/playable-item",
            label: "Playable Item",
            type: "folder" as const,
            mediaNodeKind: "resolvable",
          },
          {
            id: "sibling",
            url: "https://example.com/playable-item",
            label: "Sibling with the same URL",
            type: "folder" as const,
            mediaNodeKind: "resolvable",
          },
        ],
      },
    ]
    const resolvedChildren: Array<ExtractedLink> = [
      {
        id: "file",
        mediaNodeKind: "playable",
        url: "https://cdn.example/playable-item.mp4",
        label: "Playable Item file",
      },
    ]

    const result = attachResolvedChildren({
      links: source,
      linkId: "playable-item",
      linkUrl: "https://example.com/playable-item",
      resolvedChildren,
    })

    expect(result[0].children?.[0].children).toEqual(resolvedChildren)
    expect(result[0].children?.[1].children).toBeUndefined()
    expect(source[0].children?.[0].children).toBeUndefined()
  })
})
