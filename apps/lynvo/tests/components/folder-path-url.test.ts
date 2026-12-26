import { describe, expect, it } from "vitest"

import {
  createFolderPathSearch,
  encodeFolderPath,
  parseFolderPath,
} from "~/components/save-list/folder-path-url"
import { resolveFolderPath } from "~/components/save-list/save-list-browser-model"
import type { ExtractedLink } from "~/features/links/types"

describe("folder path URL helpers", () => {
  it("round-trips opaque ids that contain URL-reserved characters", () => {
    const folderPath = [
      { id: "parent/id+%", label: "Parent" },
      { id: "child?name", label: "Child" },
    ]

    const encodedPath = encodeFolderPath(folderPath)

    expect(encodedPath).toBe("parent%252Fid%2B%2525/child%3Fname")
    expect(parseFolderPath(createFolderPathSearch("", folderPath))).toEqual({
      hasSearchParam: true,
      ids: ["parent/id+%", "child?name"],
    })
  })

  it("reads the same folder path whether the separator is raw or re-serialized by the server", () => {
    const browserSearch =
      "?path=1%3Agroup%3Afolder-s02/1.0%3Agroup%3Afolder-s02-avc-amzn-1080p-web-dl-h264"
    // React Router serializes the query with URLSearchParams before SSR.
    const serverSearch = `?${new URLSearchParams(browserSearch).toString()}`

    expect(serverSearch).not.toBe(browserSearch)
    expect(parseFolderPath(serverSearch)).toEqual(
      parseFolderPath(browserSearch)
    )
    expect(parseFolderPath(serverSearch)).toEqual({
      hasSearchParam: true,
      ids: [
        "1:group:folder-s02",
        "1.0:group:folder-s02-avc-amzn-1080p-web-dl-h264",
      ],
    })
  })

  it("preserves unrelated search params while replacing the folder path", () => {
    expect(
      createFolderPathSearch("?group=movies&path=old", [
        { id: "new-folder", label: "New Folder" },
      ])
    ).toBe("?group=movies&path=new-folder")
    expect(createFolderPathSearch("?group=movies&path=old", [])).toBe(
      "?group=movies"
    )
  })

  it("resolves only the valid prefix of a stale path", () => {
    const links: Array<ExtractedLink> = [
      {
        id: "folder-one",
        url: "https://media.example/folder-one",
        label: "Folder One",
        mediaNodeKind: "group",
        type: "folder",
        children: [],
      },
    ]

    expect(resolveFolderPath(links, ["folder-one", "missing-folder"])).toEqual([
      { id: "folder-one", label: "Folder One" },
    ])
  })
})
