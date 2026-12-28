import { array, assert, constantFrom, property, string } from "fast-check"
import { expect, it } from "vitest"
import { parseMediaFilename } from "~shared/media-filename-parser"

import { createLinkMetadata } from "~/features/links/link-metadata-normalization"
import { getGalleryGroups } from "~/features/links/media-artwork/gallery-grouping"

const anyText = string({ unit: "binary", maxLength: 80 })
const metadata = createLinkMetadata({ meta: {} })

it("reads any filename without throwing", async () => {
  const pieces = constantFrom(
    "S01E02",
    "2024",
    "1080p",
    "[Group]",
    "Season 3",
    "- 12",
    ".",
    "(",
    ".mkv",
    "’"
  )
  await assert(
    property(anyText, array(pieces), anyText, (start, middle, end) => {
      const filename = `${start}${middle.join(" ")}${end}`
      parseMediaFilename(filename)
      const groups = getGalleryGroups([
        {
          kind: "saved" as const,
          id: "1",
          url: "https://a.example",
          title: filename,
          timestamp: 1,
          metadata,
        },
      ])
      expect(groups).toHaveLength(1)
    })
  )
})
