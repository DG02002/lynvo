import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { LinkViewItem } from "~/features/links/types"
import { useRefreshActions } from "~/features/links/use-link-actions/refresh-actions"
import { ApiClientError } from "~/lib/api/client"
import { extractionOrchestration } from "~/lib/extraction/orchestration"

describe("link refresh actions", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("records the next attempt when a saved link is refreshed", async () => {
    const item: LinkViewItem = {
      url: "https://source.example/show",
      timestamp: 1,
      metadata: {
        schemaVersion: 3,
        source: { pluginServerId: "plugin-server-one" },
        extraction: { extractedLinks: [] },
        playback: { openedUrls: [] },
        debugLog: [
          {
            at: 1,
            outcome: "failed",
            attempt: 1,
          },
        ],
      },
    }
    const updatedLinks = [
      {
        url: "https://cdn.example/show.mp4",
        label: "Show",
        type: "file" as const,
        mediaNodeKind: "playable" as const,
      },
    ]
    vi.spyOn(extractionOrchestration, "refreshSource").mockResolvedValue(
      updatedLinks
    )
    const updateLinks = vi.fn()
    const { result } = renderHook(() =>
      useRefreshActions({
        links: [{ ...item, kind: "saved" }],
        updateLinks,
        appendDebugLog: vi.fn(),
        cacheResolvedMirrors: vi.fn(),
        openSelectionDialog: vi.fn(),
        extractingItems: new Set(),
        runWithExtractingItem: async (_itemKey, task) => task(),
        ensureSessionIdentity: async () => true,
      })
    )

    await act(async () => {
      await result.current.handleSoftRefresh(item.url)
    })

    expect(updateLinks).toHaveBeenCalledWith(item.url, updatedLinks, {
      debugLogEntry: expect.objectContaining({
        outcome: "complete",
        attempt: 2,
      }),
    })
  })

  it("records the Worker request id when a refresh fails", async () => {
    const item: LinkViewItem = {
      url: "https://source.example/show",
      timestamp: 1,
      metadata: {
        schemaVersion: 3,
        source: { pluginServerId: "plugin-server-one" },
        extraction: { extractedLinks: [] },
        playback: { openedUrls: [] },
      },
    }
    const requestId = "refresh-request-123"
    const error = new ApiClientError({
      body: { _tag: "BackendError", message: "Refresh failed" },
      response: new Response(null, {
        status: 503,
        headers: { "x-request-id": requestId },
      }),
    })
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    vi.spyOn(extractionOrchestration, "refreshSource").mockRejectedValue(error)
    const appendDebugLog = vi.fn()
    const { result } = renderHook(() =>
      useRefreshActions({
        links: [{ ...item, kind: "saved" }],
        updateLinks: vi.fn(),
        appendDebugLog,
        cacheResolvedMirrors: vi.fn(),
        openSelectionDialog: vi.fn(),
        extractingItems: new Set(),
        runWithExtractingItem: async (_itemKey, task) => task(),
        ensureSessionIdentity: async () => true,
      })
    )

    await act(async () => {
      await result.current.handleSoftRefresh(item.url)
    })

    expect(appendDebugLog).toHaveBeenCalledWith(
      item.url,
      expect.objectContaining({
        outcome: "failed",
        requestId,
        httpStatus: 503,
      })
    )
  })

  it("records a pending attempt when refresh needs link selection", async () => {
    const item: LinkViewItem = {
      url: "https://source.example/show",
      timestamp: 1,
      metadata: {
        schemaVersion: 3,
        source: {
          pluginServerId: "plugin-server-one",
          pluginId: "source-one",
        },
        extraction: { extractedLinks: [] },
        playback: { openedUrls: [] },
      },
    }
    const selectableLink = {
      url: "https://cdn.example/show-episode-one.mp4",
      label: "Episode one",
      type: "file" as const,
      mediaNodeKind: "playable" as const,
    }
    vi.spyOn(extractionOrchestration, "prepareSource").mockResolvedValue({
      metadata: {},
      mergedMeta: {
        pluginServerId: "plugin-server-one",
        pluginId: "source-one",
      },
      presentation: {
        kind: "selectionDialog",
        links: [selectableLink],
      },
    })
    const appendDebugLog = vi.fn()
    const openSelectionDialog = vi.fn()
    const { result } = renderHook(() =>
      useRefreshActions({
        links: [{ ...item, kind: "saved" }],
        updateLinks: vi.fn(),
        appendDebugLog,
        cacheResolvedMirrors: vi.fn(),
        openSelectionDialog,
        extractingItems: new Set(),
        runWithExtractingItem: async (_itemKey, task) => task(),
        ensureSessionIdentity: async () => true,
      })
    )

    await act(async () => {
      await result.current.handleHardRefresh(item.url)
    })

    expect(appendDebugLog).toHaveBeenCalledWith(
      item.url,
      expect.objectContaining({ outcome: "pending", nodeCount: 1 })
    )
    expect(openSelectionDialog).toHaveBeenCalledWith(
      expect.objectContaining({ links: [selectableLink] })
    )
  })

  it("keeps every link when a failed Saved link is retried", async () => {
    const item: LinkViewItem = {
      url: "https://source.example/show",
      timestamp: 1,
      metadata: {
        schemaVersion: 3,
        source: {},
        extraction: { extractedLinks: [] },
        playback: { openedUrls: [] },
      },
    }
    const links = [
      {
        url: "https://cdn.example/show-episode-one.mp4",
        label: "Episode one",
        type: "file" as const,
        mediaNodeKind: "playable" as const,
      },
      {
        url: "https://cdn.example/show-episode-two.mp4",
        label: "Episode two",
        type: "file" as const,
        mediaNodeKind: "playable" as const,
      },
    ]
    vi.spyOn(extractionOrchestration, "prepareSource").mockResolvedValue({
      metadata: {},
      mergedMeta: {},
      presentation: { kind: "selectionDialog", links },
    })
    const updateLinks = vi.fn()
    const openSelectionDialog = vi.fn()
    const { result } = renderHook(() =>
      useRefreshActions({
        links: [{ ...item, kind: "saved" }],
        updateLinks,
        appendDebugLog: vi.fn(),
        cacheResolvedMirrors: vi.fn(),
        openSelectionDialog,
        extractingItems: new Set(),
        runWithExtractingItem: async (_itemKey, task) => task(),
        ensureSessionIdentity: async () => true,
      })
    )

    await act(async () => {
      await result.current.handleRetry(item.url)
    })

    expect(openSelectionDialog).not.toHaveBeenCalled()
    expect(updateLinks).toHaveBeenCalledWith(
      item.url,
      links,
      expect.objectContaining({
        debugLogEntry: expect.objectContaining({
          outcome: "complete",
          nodeCount: 2,
        }),
      })
    )
  })

  it("returns persisted mirrors without repeating extraction", async () => {
    const lazyItemUrl = "https://resolver.example/playable-item-one"
    const mirrors = [
      {
        id: "playable-item-one",
        mediaNodeKind: "playable" as const,
        url: "https://cdn.example/playable-item-one.mp4",
        label: "Play playable-item one",
        type: "file" as const,
      },
    ]
    const item: LinkViewItem = {
      url: "https://source.example/show",
      timestamp: 1,
      metadata: {
        schemaVersion: 3,
        source: { pluginServerId: "plugin-server-one" },
        extraction: { extractedLinks: [] },
        playback: {
          openedUrls: [],
          resolvedMirrors: { [lazyItemUrl]: mirrors },
        },
      },
    }
    const recordExtraction = vi.fn()
    const runWithExtractingItem = async <Value,>(
      itemKey: string,
      task: () => Promise<Value>
    ) => {
      recordExtraction(itemKey)
      return task()
    }
    const cacheResolvedMirrors = vi.fn()
    const { result } = renderHook(() =>
      useRefreshActions({
        links: [{ ...item, kind: "saved" }],
        updateLinks: vi.fn(),
        appendDebugLog: vi.fn(),
        cacheResolvedMirrors,
        openSelectionDialog: vi.fn(),
        extractingItems: new Set(),
        runWithExtractingItem,
        ensureSessionIdentity: async () => true,
      })
    )

    let resolved
    await act(async () => {
      resolved = await result.current.handleMirrorExpand(item.url, lazyItemUrl)
    })

    expect(resolved).toEqual(mirrors)
    expect(recordExtraction).not.toHaveBeenCalled()
    expect(cacheResolvedMirrors).not.toHaveBeenCalled()
  })

  it("bypasses persisted mirrors when refresh is requested", async () => {
    const lazyItemUrl = "https://resolver.example/playable-item-one"
    const cachedMirrors = [
      {
        id: "cached",
        mediaNodeKind: "playable" as const,
        url: "https://cdn.example/cached.mp4",
        label: "Cached mirror",
        type: "file" as const,
      },
    ]
    const item: LinkViewItem = {
      url: "https://source.example/show",
      timestamp: 1,
      metadata: {
        schemaVersion: 3,
        source: { pluginServerId: "plugin-server-one" },
        extraction: { extractedLinks: [] },
        playback: {
          openedUrls: [],
          resolvedMirrors: { [lazyItemUrl]: cachedMirrors },
        },
      },
    }
    const runWithExtractingItem = vi.fn(async () => {
      throw new Error("cache bypass reached Plugin Server boundary")
    })
    const { result } = renderHook(() =>
      useRefreshActions({
        links: [{ ...item, kind: "saved" }],
        updateLinks: vi.fn(),
        appendDebugLog: vi.fn(),
        cacheResolvedMirrors: vi.fn(),
        openSelectionDialog: vi.fn(),
        extractingItems: new Set(),
        runWithExtractingItem,
        ensureSessionIdentity: async () => true,
      })
    )

    await expect(
      act(() =>
        result.current.handleMirrorExpand(item.url, lazyItemUrl, {
          bypassCache: true,
        })
      )
    ).rejects.toThrow("cache bypass reached Plugin Server boundary")

    expect(runWithExtractingItem).toHaveBeenCalledOnce()
  })
})
