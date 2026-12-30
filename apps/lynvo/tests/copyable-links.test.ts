import { expect, it } from "vitest"

import { getCopyableLinks } from "~/features/links/copyable-links"
import type { ExtractedLink } from "~/features/links/types"

const SOURCE = "https://series.example/show"

const file: ExtractedLink = {
  label: "S01E01.mkv",
  nodeUrl: "https://series.example/file/1",
  type: "folder",
  mediaNodeKind: "resolvable",
}

const server: ExtractedLink = {
  label: "Play from Fast server",
  url: "https://fast.example/1.mkv",
  type: "file",
  mediaNodeKind: "playable",
}

const hostPage = (sourceName: string): ExtractedLink => ({
  label: sourceName,
  sourceName,
  nodeUrl: `https://${sourceName}.example/file/1`,
  type: "folder",
  mediaNodeKind: "resolvable",
  copyOnly: true,
})

it("offers the item link and lists every server and web page", () => {
  const uploadPage = { ...hostPage("upload"), sourceName: "OrbitCloud" }
  expect(
    getCopyableLinks({
      sourceUrl: SOURCE,
      link: { ...file, sourceName: "OrbitCloud" },
      servers: [server, uploadPage, server],
    })
  ).toEqual({
    pageLinks: [
      { label: "Copy item link", url: "https://series.example/file/1" },
    ],
    serverLinks: [
      { label: "Fast server", url: "https://fast.example/1.mkv" },
      { label: "upload", url: "https://upload.example/file/1" },
    ],
  })
})

it("names the pages that host the file and keeps the item link that led to them", () => {
  const { pageLinks, serverLinks } = getCopyableLinks({
    sourceUrl: SOURCE,
    link: { ...file, sourceName: "drive" },
    servers: [server, hostPage("cloud"), hostPage("drive")],
  })
  expect(pageLinks).toEqual([
    { label: "Copy item link", url: "https://series.example/file/1" },
    { label: "Copy cloud link", url: "https://cloud.example/file/1" },
    { label: "Copy drive link", url: "https://drive.example/file/1" },
  ])
  expect(serverLinks).toHaveLength(1)
})

it("offers the saved URL only for a Saved link or when there is no other", () => {
  const savedLink = { label: "Copy saved link", url: SOURCE }
  const playable = { label: "Playable link", url: "https://fast.example/1.mkv" }
  expect(getCopyableLinks({ sourceUrl: SOURCE, link: server })).toEqual({
    pageLinks: [],
    serverLinks: [playable],
  })
  expect(
    getCopyableLinks({ sourceUrl: SOURCE, isSavedLink: true, link: server })
  ).toEqual({ pageLinks: [savedLink], serverLinks: [playable] })
  expect(getCopyableLinks({ sourceUrl: SOURCE })).toEqual({
    pageLinks: [savedLink],
    serverLinks: [],
  })
})

it("shows an item link that is the host page only under the host name", () => {
  const { pageLinks } = getCopyableLinks({
    sourceUrl: SOURCE,
    link: { ...file, nodeUrl: "https://cloud.example/file/1" },
    servers: [server, hostPage("cloud")],
  })
  expect(pageLinks).toEqual([
    { label: "Copy cloud link", url: "https://cloud.example/file/1" },
  ])
})
