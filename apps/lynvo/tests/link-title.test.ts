import { describe, expect, it } from "vitest"
import { getFolderTitleFromContents } from "~shared/folder-media-identity"
import {
  getAvailableUntitledFolderTitle,
  getLinkTitle,
} from "~shared/link-title"

import type { ExtractedLink } from "~/features/links/types"

const createFileLink = (label: string): ExtractedLink => ({
  nodeKey: `file:${label}`,
  url: `https://media.example/${encodeURIComponent(label)}`,
  label,
  type: "file",
  mediaNodeKind: "playable",
})

describe("getFolderTitleFromContents", () => {
  it("names a folder of episodes after the show", () => {
    expect(
      getFolderTitleFromContents([
        createFileLink("Agent.Kim.Reactivated.S01E01.1080p.WEB-DL.mkv"),
        createFileLink("Agent.Kim.Reactivated.S01E02.1080p.WEB-DL.mkv"),
      ])
    ).toBe("Agent Kim Reactivated S01")
  })

  it("names a folder whose episodes sit in a season subfolder", () => {
    expect(
      getFolderTitleFromContents([
        {
          nodeKey: "season",
          label: "Season 1",
          type: "folder",
          mediaNodeKind: "group",
          children: [
            createFileLink("Agent.Kim.Reactivated.S01E01.1080p.WEB-DL.mkv"),
          ],
        },
      ])
    ).toBe("Agent Kim Reactivated S01")
  })

  it("leaves the season out when a folder spans seasons", () => {
    expect(
      getFolderTitleFromContents([
        createFileLink("Agent.Kim.Reactivated.S01E01.1080p.WEB-DL.mkv"),
        createFileLink("Agent.Kim.Reactivated.S02E01.1080p.WEB-DL.mkv"),
      ])
    ).toBe("Agent Kim Reactivated")
  })

  it("keeps the year that the contents state", () => {
    expect(
      getFolderTitleFromContents([
        createFileLink("Agent.Kim.Reactivated.2024.S01E01.1080p.WEB-DL.mkv"),
      ])
    ).toBe("Agent Kim Reactivated (2024) S01")
  })

  it("returns undefined for a mixed folder", () => {
    expect(
      getFolderTitleFromContents([
        createFileLink("Agent.Kim.Reactivated.S01E01.1080p.WEB-DL.mkv"),
        createFileLink("Other.Show.S01E01.1080p.WEB-DL.mkv"),
      ])
    ).toBeUndefined()
    expect(
      getFolderTitleFromContents([
        createFileLink("Agent.Kim.Reactivated.S01E01.1080p.WEB-DL.mkv"),
        createFileLink("Inception.2010.1080p.BluRay.mkv"),
      ])
    ).toBeUndefined()
  })

  it("returns undefined when no child can be identified", () => {
    expect(
      getFolderTitleFromContents([
        createFileLink("cover.jpg"),
        createFileLink("notes.txt"),
      ])
    ).toBeUndefined()
  })
})

describe("getLinkTitle", () => {
  it("keeps the source title over folder contents", () => {
    expect(
      getLinkTitle(
        "https://source.example/folder",
        { pageTitle: "Season Pack" },
        [createFileLink("Agent.Kim.Reactivated.S01E01.1080p.WEB-DL.mkv")]
      )
    ).toBe("Season Pack")
  })

  it("titles an untitled folder from its contents or the generic title", () => {
    const meta = { pageTitle: undefined }
    expect(
      getLinkTitle("https://index.example/fallback?id=abc", meta, [
        createFileLink("Agent.Kim.Reactivated.S01E01.1080p.WEB-DL.mkv"),
      ])
    ).toBe("Agent Kim Reactivated S01")
    expect(
      getLinkTitle("https://index.example/fallback?id=abc", meta, [
        createFileLink("cover.jpg"),
      ])
    ).toBe("Folder")
  })

  it("keeps the folder name from a URL path that names it", () => {
    expect(
      getLinkTitle("https://index.example/Movies/Breaking%20Bad/", {}, [
        createFileLink("cover.jpg"),
      ])
    ).toBe("Breaking Bad")
  })

  it("keeps path-named folders with benign query parameters", () => {
    expect(
      getLinkTitle("https://index.example/Breaking%20Bad/?view=list", {}, [
        createFileLink("cover.jpg"),
      ])
    ).toBe("Breaking Bad")
  })

  it.each([
    "https://index.example/fallback?id=abc",
    "https://index.example/0:fallback?token=x",
  ])("treats query-addressed fallback URLs as untitled folders: %s", (url) => {
    expect(
      getLinkTitle(url, {}, [
        createFileLink("Agent.Kim.Reactivated.S01E01.1080p.WEB-DL.mkv"),
      ])
    ).toBe("Agent Kim Reactivated S01")
  })

  it("keeps the URL filename when there are no extracted links", () => {
    expect(getLinkTitle("https://index.example/fallback?id=abc", {})).toBe(
      "fallback"
    )
  })
})

describe("getAvailableUntitledFolderTitle", () => {
  it("numbers the generic title against the existing titles", () => {
    expect(getAvailableUntitledFolderTitle(new Set())).toBe("Folder")
    expect(getAvailableUntitledFolderTitle(new Set(["Folder"]))).toBe(
      "Folder (2)"
    )
    expect(
      getAvailableUntitledFolderTitle(new Set(["Folder", "Folder (2)"]))
    ).toBe("Folder (3)")
  })

  it("takes the lowest unused number", () => {
    expect(
      getAvailableUntitledFolderTitle(new Set(["Folder", "Folder (3)"]))
    ).toBe("Folder (2)")
    expect(getAvailableUntitledFolderTitle(new Set(["Folder (2)"]))).toBe(
      "Folder"
    )
  })
})
