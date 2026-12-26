import { fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"

import { LinkSelectionDialog } from "~/components/send-link/link-selection-dialog"
import { attachResolvedChildren } from "~/features/links/link-tree-metadata"
import type { ExtractedLink } from "~/features/links/types"

interface UnresolvedItemHarnessProps {
  resolveFolder: () => Promise<Array<ExtractedLink>>
}

const UnresolvedItemHarness = ({
  resolveFolder,
}: UnresolvedItemHarnessProps) => {
  const [links, setLinks] = useState<Array<ExtractedLink>>([
    {
      id: "lazy-folder",
      url: "https://drive.example/0:/lazy-folder/",
      label: "Unresolved item",
      mediaNodeKind: "resolvable",
      type: "folder",
      selectable: true,
      children: [],
      childrenResolved: false,
    },
  ])

  return (
    <LinkSelectionDialog
      open
      onOpenChange={vi.fn()}
      links={links}
      onConfirm={vi.fn()}
      onExpandFolder={async (linkId, linkUrl) => {
        const resolvedChildren = await resolveFolder()
        setLinks((currentLinks) =>
          attachResolvedChildren({
            links: currentLinks,
            linkId,
            linkUrl,
            resolvedChildren,
          })
        )
        return resolvedChildren
      }}
    />
  )
}

const getTreeItemRow = (treeItem: HTMLElement) => {
  const row = treeItem.querySelector<HTMLElement>('[tabindex="0"]')
  if (!row) {
    throw new Error("Expected the tree item to contain a focusable row")
  }
  return row
}

describe("LinkSelectionDialog", () => {
  it("selects and clears every selectable link", () => {
    const onConfirm = vi.fn()
    render(
      <LinkSelectionDialog
        open
        onOpenChange={vi.fn()}
        links={[
          {
            id: "group",
            url: "",
            label: "Group",
            mediaNodeKind: "group",
            type: "folder",
            selectable: false,
            children: [
              {
                id: "video-one",
                url: "https://cdn.example/video-one.mkv",
                label: "Video One",
                mediaNodeKind: "playable",
                type: "file",
              },
              {
                id: "video-two",
                url: "https://cdn.example/video-two.mkv",
                label: "Video Two",
                mediaNodeKind: "playable",
                type: "file",
              },
            ],
          },
        ]}
        onConfirm={onConfirm}
      />
    )

    expect(screen.getByText("0 selected")).toBeVisible()
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Select all",
      })
    )
    expect(screen.getByText("2 selected")).toBeVisible()
    expect(screen.getAllByRole("checkbox")).toHaveLength(2)
    expect(
      screen
        .getAllByRole("checkbox")
        .every((checkbox) => checkbox.hasAttribute("data-checked"))
    ).toBe(true)

    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    expect(onConfirm).toHaveBeenCalledWith([
      expect.objectContaining({ id: "video-one" }),
      expect.objectContaining({ id: "video-two" }),
    ])

    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Select all",
      })
    )
    expect(screen.getByText("0 selected")).toBeVisible()
    expect(
      screen
        .getAllByRole("checkbox")
        .every((checkbox) => !checkbox.hasAttribute("data-checked"))
    ).toBe(true)
  })

  it("uses a non-selectable group checkbox to toggle its selectable children", () => {
    const onConfirm = vi.fn()
    render(
      <LinkSelectionDialog
        open
        onOpenChange={vi.fn()}
        links={[
          {
            nodeKey: "0:group:season-one",
            id: "season-one",
            label: "Season 1",
            mediaNodeKind: "group",
            type: "folder",
            selectable: false,
            children: [
              {
                nodeKey: "0.0:group:quality-folder",
                id: "quality-folder",
                label: "2160p",
                mediaNodeKind: "group",
                type: "folder",
                selectable: true,
                children: [
                  {
                    nodeKey:
                      "0.0.0:playable:https://cdn.example/episode-one.mkv",
                    id: "episode-one",
                    url: "https://cdn.example/episode-one.mkv",
                    label: "Episode One",
                    mediaNodeKind: "playable",
                    type: "file",
                  },
                ],
              },
              {
                nodeKey: "0.1:playable:https://cdn.example/episode-two.mkv",
                id: "episode-two",
                url: "https://cdn.example/episode-two.mkv",
                label: "Episode Two",
                mediaNodeKind: "playable",
                type: "file",
              },
            ],
          },
        ]}
        onConfirm={onConfirm}
      />
    )

    const seasonRow = screen.getByRole("treeitem", { name: /Season 1/ })
    expect(seasonRow.parentElement).toHaveAttribute("role", "tree")
    expect(seasonRow).toHaveAttribute("aria-level", "1")
    expect(seasonRow).toHaveAttribute("aria-posinset", "1")
    expect(seasonRow).toHaveAttribute("aria-setsize", "1")
    const seasonRowControl = getTreeItemRow(seasonRow)
    seasonRowControl.focus()
    expect(seasonRowControl).toHaveFocus()
    fireEvent.click(screen.getByText("Season 1"))
    expect(seasonRow).toHaveAttribute("aria-expanded", "true")
    const qualityFolderRow = screen.getByRole("treeitem", { name: /2160p/ })
    expect(qualityFolderRow.parentElement).toHaveAttribute("role", "group")
    expect(qualityFolderRow).toHaveAttribute("aria-level", "2")
    expect(qualityFolderRow).toHaveAttribute("aria-posinset", "1")
    expect(qualityFolderRow).toHaveAttribute("aria-setsize", "2")
    fireEvent.click(screen.getByText("2160p"))
    expect(qualityFolderRow).toHaveAttribute("aria-expanded", "true")
    const episodeOneRow = screen.getByRole("treeitem", { name: /Episode One/ })
    expect(episodeOneRow).toHaveAttribute("aria-level", "3")
    expect(episodeOneRow).toHaveAttribute("aria-posinset", "1")
    expect(episodeOneRow).toHaveAttribute("aria-setsize", "1")

    fireEvent.click(screen.getByRole("checkbox", { name: "Select Season 1" }))
    expect(screen.getByText("3 selected")).toBeVisible()
    expect(seasonRow).toHaveAttribute("aria-expanded", "true")
    expect(
      screen.getByRole("checkbox", { name: "Select 2160p" })
    ).toHaveAttribute("data-checked")
    expect(
      screen.getByRole("checkbox", { name: "Select Episode One" })
    ).toHaveAttribute("data-checked")
    expect(
      screen.getByRole("checkbox", { name: "Select Episode Two" })
    ).toHaveAttribute("data-checked")

    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    expect(onConfirm).toHaveBeenCalledWith([
      expect.objectContaining({ id: "quality-folder" }),
      expect.objectContaining({ id: "episode-two" }),
    ])
  })

  it("selects a folder from the checkbox keyboard path without expanding it", () => {
    render(
      <LinkSelectionDialog
        open
        onOpenChange={vi.fn()}
        links={[
          {
            id: "season-one",
            label: "Season 1",
            mediaNodeKind: "group",
            type: "folder",
            selectable: false,
            children: [
              {
                id: "episode-one",
                url: "https://cdn.example/episode-one.mkv",
                label: "Episode One",
                mediaNodeKind: "playable",
                type: "file",
              },
            ],
          },
        ]}
        onConfirm={vi.fn()}
      />
    )

    const seasonRow = screen.getByRole("treeitem", { name: /Season 1/ })
    expect(seasonRow).toHaveAttribute("aria-expanded", "false")

    const checkbox = screen.getByRole("checkbox", { name: "Select Season 1" })
    checkbox.focus()
    fireEvent.keyDown(checkbox, { key: " " })
    // jsdom does not synthesize the browser's Space-to-click activation.
    checkbox.click()

    expect(checkbox).toBeChecked()
    expect(screen.getByText("1 selected")).toBeVisible()
    expect(seasonRow).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByText("Episode One")).not.toBeInTheDocument()

    fireEvent.keyDown(checkbox, { key: "Enter" })
    expect(seasonRow).toHaveAttribute("aria-expanded", "false")
  })

  it("does not expand selected child folders when their parent is opened", () => {
    render(
      <LinkSelectionDialog
        open
        onOpenChange={vi.fn()}
        links={[
          {
            id: "season-one",
            label: "Season 1",
            mediaNodeKind: "group",
            type: "folder",
            selectable: false,
            children: [
              {
                id: "quality-folder",
                label: "2160p",
                mediaNodeKind: "group",
                type: "folder",
                selectable: true,
                children: [
                  {
                    id: "episode-one",
                    url: "https://cdn.example/episode-one.mkv",
                    label: "Episode One",
                    mediaNodeKind: "playable",
                    type: "file",
                  },
                ],
              },
            ],
          },
        ]}
        onConfirm={vi.fn()}
      />
    )

    fireEvent.click(screen.getByRole("checkbox", { name: "Select Season 1" }))
    fireEvent.click(screen.getByText("Season 1"))

    const qualityFolderRow = screen.getByRole("treeitem", { name: /2160p/ })
    expect(qualityFolderRow).toHaveAttribute("aria-expanded", "false")
    expect(screen.queryByText("Episode One")).not.toBeInTheDocument()
  })

  it("toggles a file when its row is clicked or activated with the keyboard", () => {
    const onConfirm = vi.fn()
    render(
      <LinkSelectionDialog
        open
        onOpenChange={vi.fn()}
        links={[
          {
            id: "video-one",
            url: "https://cdn.example/video-one.mkv",
            label: "Video One",
            mediaNodeKind: "playable",
            type: "file",
          },
        ]}
        onConfirm={onConfirm}
      />
    )

    const fileRow = screen.getByRole("treeitem", { name: /Video One/ })
    fireEvent.click(screen.getByText("Video One"))
    expect(screen.getByText("1 selected")).toBeVisible()

    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    expect(onConfirm).toHaveBeenCalledWith([
      expect.objectContaining({ id: "video-one" }),
    ])

    const fileRowControl = getTreeItemRow(fileRow)
    fileRowControl.focus()
    fireEvent.keyDown(fileRowControl, { key: "Enter" })
    expect(screen.getByText("0 selected")).toBeVisible()
  })

  it("toggles every link when the Select all label text is clicked", () => {
    render(
      <LinkSelectionDialog
        open
        onOpenChange={vi.fn()}
        links={[
          {
            id: "video-one",
            url: "https://cdn.example/video-one.mkv",
            label: "Video One",
            mediaNodeKind: "playable",
            type: "file",
          },
          {
            id: "video-two",
            url: "https://cdn.example/video-two.mkv",
            label: "Video Two",
            mediaNodeKind: "playable",
            type: "file",
          },
        ]}
        onConfirm={vi.fn()}
      />
    )

    fireEvent.click(screen.getByText("Select all"))
    expect(screen.getByText("2 selected")).toBeVisible()

    fireEvent.click(screen.getByText("Select all"))
    expect(screen.getByText("0 selected")).toBeVisible()
  })

  it("selects children discovered after a selected unresolved item is expanded", async () => {
    const resolveFolder = vi.fn().mockResolvedValue([
      {
        id: "video-one",
        url: "https://cdn.example/video-one.mkv",
        label: "Video One",
        mediaNodeKind: "playable",
        type: "file",
      },
    ])
    render(<UnresolvedItemHarness resolveFolder={resolveFolder} />)

    fireEvent.click(
      screen.getByRole("checkbox", { name: "Select Unresolved item" })
    )
    fireEvent.click(screen.getByText("Unresolved item"))
    await screen.findByText("Video One")

    expect(
      screen.getByRole("checkbox", { name: "Select Unresolved item" })
    ).toBeChecked()
    expect(
      screen.getByRole("checkbox", { name: "Select Video One" })
    ).toBeChecked()
  })

  it("selects an unresolved item without expanding it when its checkbox is selected", () => {
    const resolveFolder = vi.fn().mockResolvedValue([])
    render(<UnresolvedItemHarness resolveFolder={resolveFolder} />)

    fireEvent.click(
      screen.getByRole("checkbox", { name: "Select Unresolved item" })
    )

    expect(
      screen.getByRole("checkbox", { name: "Select Unresolved item" })
    ).toBeChecked()
    expect(resolveFolder).not.toHaveBeenCalled()
    expect(
      screen.getByRole("treeitem", { name: /Unresolved item/ })
    ).toHaveAttribute("data-folder-state", "lazy-closed")
  })

  it("loads and expands an unresolved item when its row is opened", async () => {
    let finishFolderResolution:
      | ((links: Array<ExtractedLink>) => void)
      | undefined
    const resolveFolder = vi.fn(
      () =>
        new Promise<Array<ExtractedLink>>((resolve) => {
          finishFolderResolution = resolve
        })
    )
    render(<UnresolvedItemHarness resolveFolder={resolveFolder} />)

    fireEvent.click(screen.getByText("Unresolved item"))

    const folderTreeItem = screen.getByRole("treeitem", {
      name: /Unresolved item/,
    })
    expect(
      await screen.findByRole("status", { name: "Loading Unresolved item…" })
    ).toBeVisible()
    const resolvingPulse = folderTreeItem.querySelector(
      ".loading-skeleton-pulse"
    )
    expect(resolvingPulse).toBeInTheDocument()
    finishFolderResolution?.([
      {
        id: "video-one",
        url: "https://cdn.example/video-one.mkv",
        label: "Video One",
        mediaNodeKind: "playable",
        type: "file",
        size: "2.4 GB",
      },
    ])
    expect(await screen.findByText("Video One")).toBeVisible()
    expect(resolveFolder).toHaveBeenCalledTimes(1)
    expect(folderTreeItem).toHaveAttribute("aria-expanded", "true")
  })

  it("formats the page title and pipe-separated audio metadata", () => {
    render(
      <LinkSelectionDialog
        open
        onOpenChange={vi.fn()}
        links={[]}
        onConfirm={vi.fn()}
        pluginIcon="https://plugin-server.example/plugin.webp"
        pluginName="Example Plugin"
        pageTitle="Sample Collection (2024)"
        audioInfo="Hindi| English| Korean"
      />
    )

    expect(screen.getByText("Example Plugin")).toHaveClass(
      "text-lg",
      "md:text-xl",
      "leading-tight"
    )
    expect(screen.getByText("Example Plugin")).not.toHaveClass("leading-none")
    expect(
      document.querySelector(
        'img[src="https://plugin-server.example/plugin.webp"]'
      )
    ).toHaveClass("size-10", "md:size-12")
    expect(
      screen.getByRole("heading", {
        name: "Sample Collection (2024)",
      })
    ).toHaveClass("text-base", "sm:text-lg")
    expect(screen.getByText("Hindi, English, Korean")).toBeVisible()
    expect(screen.queryByText(/Audio:/)).not.toBeInTheDocument()
  })

  it("lists quality folders highest resolution first, then by total size", () => {
    const qualityFolder = (label: string, fileSize: string): ExtractedLink => ({
      id: label,
      url: "",
      label,
      mediaNodeKind: "group",
      type: "folder",
      selectable: false,
      children: [
        {
          id: `${label}-file`,
          url: `https://cdn.example/${label.replaceAll(" ", "-")}.mkv`,
          label: `${label}.mkv`,
          mediaNodeKind: "playable",
          type: "file",
          size: fileSize,
        },
      ],
    })
    const expectedLabels = [
      "AVC 1080p BluRay REMUX",
      "AVC AMZN 1080p WEB-DL",
      "HEVC AMZN 1080p WEB-DL",
      "AVC AMZN 720p WEB-DL",
    ]

    render(
      <LinkSelectionDialog
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
        links={[
          qualityFolder("AVC AMZN 720p WEB-DL", "2.10 GB"),
          qualityFolder("HEVC AMZN 1080p WEB-DL", "900 MB"),
          qualityFolder("AVC AMZN 1080p WEB-DL", "933.24 MB"),
          qualityFolder("AVC 1080p BluRay REMUX", "1.57 GB"),
        ]}
      />
    )

    const topLevelTreeItems = screen
      .getAllByRole("treeitem")
      .filter((treeItem) => treeItem.getAttribute("aria-level") === "1")
    expect(
      topLevelTreeItems.map((treeItem) =>
        expectedLabels.find((label) => treeItem.textContent?.includes(label))
      )
    ).toEqual(expectedLabels)
  })

  it("closes from the Cancel action without showing a close icon", () => {
    const onOpenChange = vi.fn()
    render(
      <LinkSelectionDialog
        open
        onOpenChange={onOpenChange}
        links={[]}
        onConfirm={vi.fn()}
        pluginName="Sample Cloud Drive Index"
      />
    )

    expect(
      screen.queryByRole("button", { name: "Close link selection" })
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("does not reserve trailing metadata space when a row has none", () => {
    render(
      <LinkSelectionDialog
        open
        onOpenChange={vi.fn()}
        links={[
          {
            id: "folder-without-metadata",
            url: "https://drive.example/folder-without-metadata",
            label: "Folder without metadata",
            mediaNodeKind: "resolvable",
            type: "folder",
          },
          {
            id: "file-with-size",
            url: "https://drive.example/file-with-size.mkv",
            label: "File with size",
            mediaNodeKind: "playable",
            type: "file",
            size: "1.2 GB",
          },
        ]}
        onConfirm={vi.fn()}
      />
    )

    expect(
      getTreeItemRow(
        screen.getByRole("treeitem", { name: /Folder without metadata/ })
      )
    ).toHaveClass("grid-cols-[1.25rem_1.5rem_minmax(0,1fr)]")
    expect(
      getTreeItemRow(screen.getByRole("treeitem", { name: /File with size/ }))
    ).toHaveClass("grid-cols-[1.25rem_1.5rem_minmax(0,1fr)_4rem]")
  })
})
