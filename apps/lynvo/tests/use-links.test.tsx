import { act, renderHook, waitFor } from "@testing-library/react"
import { renderToString } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { toast } from "~/components/ui/toast"
import type { RealtimeContextValue } from "~/context/realtime-context"
import type { LinkMetadata, LinkViewItem } from "~/features/links/types"
import { useLinksWithRuntime } from "~/features/links/use-links"
import type { SavedLinkResponseBody } from "~/features/links/use-links/api"
import { clearLinksSnapshotStores } from "~/features/links/use-links/links-store"

import { readJsonInitBody, requestUrl } from "./support/request-inspection"

const realtime = {
  status: "connected" as const,
  connectionGeneration: 1,
  subscribe: vi.fn(() => () => undefined),
}

const createRealtimeHarness = () => {
  let listener: ((message: RealtimeMessage) => void) | undefined
  const realtimeWithListener: RealtimeContextValue = {
    ...realtime,
    subscribe: vi.fn((nextListener) => {
      listener = nextListener
      return () => {
        if (listener === nextListener) {
          listener = undefined
        }
      }
    }),
  }
  return {
    realtime: realtimeWithListener,
    get hasListener() {
      return listener !== undefined
    },
    notify: (message: RealtimeMessage) => listener?.(message),
  }
}

const bulkDeleteRequestPath = (input: RequestInfo | URL): string =>
  new URL(requestUrl(input), "http://localhost").pathname

const renderLinksHook = () =>
  renderHook(() =>
    useLinksWithRuntime({}, { user: { sub: "user-1" }, realtime })
  )

const metadata = (label: string): LinkMetadata => ({
  schemaVersion: 3,
  source: { title: label },
  extraction: {
    extractedLinks: [
      {
        nodeKey: `test:${label}`,
        id: label,
        url: `https://cdn.example.com/${label}`,
        label,
        type: "file",
        mediaNodeKind: "playable",
      },
    ],
  },
  playback: { openedUrls: [] },
})

const serverRecord = (
  id: string,
  overrides: Partial<{
    url: string
    title: string | null
    metaJson: string
    createdAt: number
    updatedAt: number
  }> = {}
) => ({
  id,
  url: overrides.url ?? `https://example.com/${id}`,
  title:
    overrides.title === undefined ? "Native link" : (overrides.title ?? null),
  metaJson:
    overrides.metaJson === undefined
      ? JSON.stringify(metadata("native-file"))
      : overrides.metaJson,
  createdAt: overrides.createdAt ?? 100,
  updatedAt: overrides.updatedAt ?? 100,
})

const createGroupItems = (count: number): Array<LinkViewItem> =>
  Array.from({ length: count }, (_, index) => ({
    id: `group-link-${index}`,
    url: `https://example.com/group-link-${index}`,
    timestamp: 100,
    metadata: metadata(`group-file-${index}`),
  }))

const respondBulkDelete = (body: {
  success: boolean
  replayed: boolean
  deletedLinks: number
  dataVersion: number
}) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })

const fetchResponses = vi.fn()

const countListRequests = (): number =>
  fetchResponses.mock.calls.filter(
    ([path]) => String(path) === "/api/data/links"
  ).length

vi.stubGlobal("fetch", vi.fn(fetchResponses))

const respondJson = (
  body: SavedLinkResponseBody,
  headers: Record<string, string> = {}
) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json", ...headers },
  })

describe("useLinks", () => {
  beforeEach(() => {
    clearLinksSnapshotStores()
    vi.clearAllMocks()
    document.head.innerHTML = ""
    fetchResponses.mockImplementation(async (input: RequestInfo | URL) => {
      const path = requestUrl(input)
      if (path === "/api/data/links") {
        return respondJson(
          { links: [serverRecord("link-native")] },
          { "X-Lynvo-Data-Version": "5" }
        )
      }
      if (path === "/api/data/links/create-or-update") {
        return respondJson({
          id: "created-link",
          replayed: false,
          dataVersion: 6,
        })
      }
      if (path === "/api/data/links/apply-metadata-operation") {
        return respondJson({ success: true, replayed: false, dataVersion: 6 })
      }
      throw new Error(`Unexpected request: ${path}`)
    })
  })

  it("uses a server-rendered snapshot without a client refetch", () => {
    const initialItem: LinkViewItem = {
      id: "cached-link",
      url: "https://example.com/cached-link",
      timestamp: 100,
      metadata: metadata("cached-file"),
    }

    const { result } = renderHook(() =>
      useLinksWithRuntime(
        {
          initialItems: [initialItem],
          initialSnapshotMeta: { hasRouteSnapshot: true, dataVersion: 5 },
        },
        { user: { sub: "cached-user" }, realtime }
      )
    )

    expect(result.current.links).toMatchObject([
      { id: "cached-link", kind: "saved" },
    ])
    expect(result.current.isLoading).toBe(false)
    expect(fetchResponses).not.toHaveBeenCalled()
  })

  it("uses the server snapshot before realtime connects", () => {
    const initialItem: LinkViewItem = {
      id: "cached-link",
      url: "https://example.com/cached-link",
      timestamp: 100,
      metadata: metadata("cached-file"),
    }
    const connectingRealtime = {
      ...realtime,
      status: "connecting" as const,
    }

    renderHook(() =>
      useLinksWithRuntime(
        {
          initialItems: [initialItem],
          initialSnapshotMeta: { hasRouteSnapshot: true, dataVersion: 5 },
        },
        { user: { sub: "connecting-user" }, realtime: connectingRealtime }
      )
    )

    expect(fetchResponses).not.toHaveBeenCalled()
  })

  it("applies changed route items even when the data version is unchanged", async () => {
    const firstItem: LinkViewItem = {
      id: "first-link",
      url: "https://example.com/first-link",
      timestamp: 100,
      metadata: metadata("first-file"),
    }
    const nextItem: LinkViewItem = {
      id: "next-link",
      url: "https://example.com/next-link",
      timestamp: 100,
      metadata: metadata("next-file"),
    }
    const { result, rerender } = renderHook(
      ({ items }: { items: Array<LinkViewItem> }) =>
        useLinksWithRuntime(
          {
            initialItems: items,
            initialSnapshotMeta: { hasRouteSnapshot: true, dataVersion: 5 },
          },
          { user: { sub: "same-version-user" }, realtime }
        ),
      { initialProps: { items: [firstItem] } }
    )

    expect(result.current.links[0]?.id).toBe("first-link")
    rerender({ items: [nextItem] })

    await waitFor(() => expect(result.current.links[0]?.id).toBe("next-link"))
    expect(fetchResponses).not.toHaveBeenCalled()
  })

  it("refreshes when realtime reports a newer data version", async () => {
    let notify: ((message: RealtimeMessage) => void) | undefined
    const realtimeWithListener: RealtimeContextValue = {
      ...realtime,
      subscribe: vi.fn((listener) => {
        notify = listener
        return () => {
          if (notify === listener) {
            notify = undefined
          }
        }
      }),
    }

    renderHook(() =>
      useLinksWithRuntime(
        {
          initialItems: [],
          initialSnapshotMeta: { hasRouteSnapshot: true, dataVersion: 5 },
        },
        {
          user: { sub: "realtime-version-user" },
          realtime: realtimeWithListener,
        }
      )
    )

    await waitFor(() => expect(notify).toBeTypeOf("function"))
    expect(fetchResponses).not.toHaveBeenCalled()

    act(() => {
      notify?.({ type: "data-changed", payload: { version: 6 } })
      notify?.({ type: "data-changed", payload: { version: 6 } })
    })
    await waitFor(() => {
      expect(
        fetchResponses.mock.calls.filter(
          ([path]) => String(path) === "/api/data/links"
        )
      ).toHaveLength(1)
    })

    act(() => {
      notify?.({
        type: "session_hello",
        userId: "realtime-version-user",
        sessionId: "session-1",
        dataVersion: 7,
      })
    })
    await waitFor(() => {
      expect(
        fetchResponses.mock.calls.filter(
          ([path]) => String(path) === "/api/data/links"
        )
      ).toHaveLength(2)
    })
  })

  it("shares a scheduled refresh with an offline poll already in flight", async () => {
    let notify: ((message: RealtimeMessage) => void) | undefined
    let offlinePoll: (() => void) | undefined
    let scheduledRefresh: (() => void) | undefined
    let resolveListResponse: ((response: Response) => void) | undefined
    const listResponse = new Promise<Response>((resolve) => {
      resolveListResponse = resolve
    })
    fetchResponses.mockImplementation(async (input: RequestInfo | URL) => {
      const path = requestUrl(input)
      if (path === "/api/data/links") {
        return await listResponse
      }
      throw new Error(`Unexpected request: ${path}`)
    })
    const setIntervalSpy = vi
      .spyOn(window as Window, "setInterval")
      .mockImplementation((handler: TimerHandler) => {
        // SAFETY: this hook registers a function callback, never a string timer.
        offlinePoll = handler as () => void
        return 1
      })
    const setTimeoutSpy = vi
      .spyOn(window as Window, "setTimeout")
      .mockImplementation((handler: TimerHandler) => {
        // SAFETY: this hook registers a function callback, never a string timer.
        scheduledRefresh = handler as () => void
        return 2
      })
    const realtimeWhileConnecting: RealtimeContextValue = {
      ...realtime,
      status: "connecting",
      subscribe: vi.fn((listener) => {
        notify = listener
        return () => {
          if (notify === listener) {
            notify = undefined
          }
        }
      }),
    }

    const { result, unmount } = renderHook(() =>
      useLinksWithRuntime(
        {
          initialItems: [],
          initialSnapshotMeta: { hasRouteSnapshot: true, dataVersion: 5 },
        },
        {
          user: { sub: "single-flight-user" },
          realtime: realtimeWhileConnecting,
        }
      )
    )

    try {
      expect(notify).toBeTypeOf("function")
      expect(offlinePoll).toBeTypeOf("function")
      act(() => notify?.({ type: "data-changed", payload: { version: 6 } }))
      expect(scheduledRefresh).toBeTypeOf("function")

      await act(async () => {
        scheduledRefresh?.()
        await Promise.resolve()
      })
      expect(countListRequests()).toBe(1)

      act(() => {
        offlinePoll?.()
      })
      expect(countListRequests()).toBe(1)

      await act(async () => {
        resolveListResponse?.(
          respondJson(
            { links: [serverRecord("single-flight-result")] },
            { "X-Lynvo-Data-Version": "6" }
          )
        )
        await listResponse
      })
      setIntervalSpy.mockRestore()
      setTimeoutSpy.mockRestore()
      await waitFor(() =>
        expect(result.current.links[0]?.id).toBe("single-flight-result")
      )
      expect(countListRequests()).toBe(1)
    } finally {
      unmount()
      setIntervalSpy.mockRestore()
      setTimeoutSpy.mockRestore()
    }
  })

  it("revalidates a cached snapshot when realtime is not connected", async () => {
    const initialItem: LinkViewItem = {
      id: "cached-link",
      url: "https://example.com/cached-link",
      timestamp: 100,
      metadata: metadata("cached-file"),
    }
    const connected = renderHook(() =>
      useLinksWithRuntime(
        {
          initialItems: [initialItem],
          initialSnapshotMeta: { hasRouteSnapshot: true, dataVersion: 5 },
        },
        { user: { sub: "revalidate-user" }, realtime }
      )
    )
    connected.unmount()
    fetchResponses.mockClear()

    const offlineRealtime = {
      ...realtime,
      status: "connecting" as const,
    }
    renderHook(() =>
      useLinksWithRuntime(
        {},
        { user: { sub: "revalidate-user" }, realtime: offlineRealtime }
      )
    )

    await waitFor(() => {
      expect(
        fetchResponses.mock.calls.some(
          ([path]) => String(path) === "/api/data/links"
        )
      ).toBe(true)
    })
  })

  it("does not treat an authoritative empty snapshot as hydration", () => {
    const HydrationProbe = () => {
      const { isHydrating } = useLinksWithRuntime(
        {
          initialItems: [],
          initialSnapshotMeta: { hasRouteSnapshot: true, dataVersion: 1 },
        },
        { user: { sub: "user-1" } }
      )

      return <span>{String(isHydrating)}</span>
    }

    expect(renderToString(<HydrationProbe />)).toContain("<span>false</span>")
  })

  it("renders the authoritative server snapshot", async () => {
    const { result } = renderLinksHook()

    await waitFor(() => expect(result.current.links).toHaveLength(1))
    expect(result.current.links[0]).toMatchObject({
      id: "link-native",
      title: "Native link",
      kind: "saved",
    })
    expect(result.current.isLoading).toBe(false)
  })

  it("creates links through the Worker API with a temporary prepend", async () => {
    const { result } = renderLinksHook()
    await waitFor(() => expect(result.current.links).toHaveLength(1))

    let createdResult: unknown
    await act(async () => {
      createdResult = await result.current.actions.add(
        "https://example.com/new",
        { title: "Created link" }
      )
    })

    expect(createdResult).toEqual({ kind: "saved", id: "created-link" })
    const createRequest = fetchResponses.mock.calls.find(
      ([path]) => String(path) === "/api/data/links/create-or-update"
    )
    if (!createRequest) {
      throw new Error("Create-link request was not sent")
    }
    const [, createRequestInit] = createRequest
    const payload = JSON.parse(String(createRequestInit.body))
    expect(payload).toMatchObject({
      url: "https://example.com/new",
      title: "Created link",
      operationId: expect.any(String),
    })
    await waitFor(() => {
      const visibleIds = result.current.links.map((item) => item.id)
      expect(visibleIds).toContain("link-native")
      expect(visibleIds).not.toContain(expect.stringMatching(/^temp:/))
    })
    await waitFor(() => expect(countListRequests()).toBe(2))
    expect(countListRequests()).toBe(2)
  })

  it("coalesces a save response with duplicate realtime notifications", async () => {
    let notify: ((message: RealtimeMessage) => void) | undefined
    const realtimeWithListener: RealtimeContextValue = {
      ...realtime,
      subscribe: vi.fn((listener) => {
        notify = listener
        return () => {
          if (notify === listener) {
            notify = undefined
          }
        }
      }),
    }

    const { result } = renderHook(() =>
      useLinksWithRuntime(
        {
          initialItems: [],
          initialSnapshotMeta: { hasRouteSnapshot: true, dataVersion: 5 },
        },
        { user: { sub: "save-refetch-user" }, realtime: realtimeWithListener }
      )
    )

    await waitFor(() => expect(notify).toBeTypeOf("function"))
    await act(async () => {
      await result.current.actions.add("https://example.com/save-refetch")
      notify?.({ type: "data-changed", payload: { version: 6 } })
      notify?.({ type: "data-changed", payload: { version: 6 } })
    })

    await waitFor(() => expect(countListRequests()).toBe(1))
    expect(countListRequests()).toBe(1)
  })

  it("marks links opened through the metadata operation endpoint", async () => {
    const { result } = renderLinksHook()
    await waitFor(() => expect(result.current.links).toHaveLength(1))

    act(() => {
      result.current.actions.markOpened(
        "https://example.com/link-native",
        "https://cdn.example.com/native-file"
      )
    })

    await waitFor(() => {
      const metadataRequest = fetchResponses.mock.calls.find(
        ([path]) => String(path) === "/api/data/links/apply-metadata-operation"
      )
      if (!metadataRequest) {
        throw new Error("Metadata operation request was not sent")
      }
      const [, requestInit] = metadataRequest
      expect(JSON.parse(String(requestInit.body))).toMatchObject({
        id: "link-native",
        operation: {
          kind: "markOpened",
          linkUrl: "https://cdn.example.com/native-file",
        },
        operationId: expect.any(String),
      })
    })
    await waitFor(() => {
      expect(result.current.links[0]?.metadata.playback.openedUrls).toContain(
        "https://cdn.example.com/native-file"
      )
    })
  })

  it("writes a retry log with a successful extraction replacement", async () => {
    const { result } = renderLinksHook()
    await waitFor(() => expect(result.current.links).toHaveLength(1))

    const retryLogEntry = {
      at: 200,
      outcome: "complete" as const,
      attempt: 2,
      nodeCount: 1,
    }
    const refreshedLink = {
      nodeKey: "test:refreshed",
      id: "refreshed",
      url: "https://cdn.example.com/refreshed",
      label: "Refreshed",
      type: "file" as const,
      mediaNodeKind: "playable" as const,
    }

    act(() => {
      result.current.actions.updateLinks(
        "https://example.com/link-native",
        [refreshedLink],
        { debugLogEntry: retryLogEntry }
      )
    })

    await waitFor(() => {
      const metadataRequest = fetchResponses.mock.calls.find(
        ([path]) => String(path) === "/api/data/links/apply-metadata-operation"
      )
      if (!metadataRequest) {
        throw new Error("Metadata operation request was not sent")
      }
      const [, requestInit] = metadataRequest
      const { operation } = JSON.parse(String(requestInit.body))
      expect(operation).toMatchObject({ kind: "replaceExtraction" })
      expect(JSON.parse(operation.debugLogEntryJson)).toEqual(retryLogEntry)
    })
  })

  it("hides a whole group at once and deletes it in chunks of 50", async () => {
    const groupItems = createGroupItems(51)
    const deletedChunks: Array<Array<string>> = []
    const deleteRequests: Array<Request> = []
    document.head.innerHTML = `
      <meta name="csrf-token" content="csrf-token">
      <meta name="lynvo-user-id" content="user-1">
      <meta name="lynvo-session-id" content="session-1">
    `
    fetchResponses.mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = requestUrl(input)
        if (bulkDeleteRequestPath(input) === "/api/data/links/delete-many") {
          deleteRequests.push(
            new Request(new URL(requestUrl(input), "http://localhost"), init)
          )
          const body = readJsonInitBody(init)
          if (
            !("ids" in body) ||
            !Array.isArray(body.ids) ||
            !body.ids.every((id: unknown) => typeof id === "string")
          ) {
            throw new Error("Expected link IDs")
          }
          const ids: Array<string> = body.ids
          deletedChunks.push(ids)
          return new Response(
            JSON.stringify({
              success: true,
              replayed: false,
              deletedLinks: ids.length,
              dataVersion: 6,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        }
        if (path === "/api/data/links") {
          return respondJson({ links: [] }, { "X-Lynvo-Data-Version": "6" })
        }
        throw new Error(`Unexpected request: ${path}`)
      }
    )
    const { result } = renderHook(() =>
      useLinksWithRuntime(
        {
          initialItems: groupItems,
          initialSnapshotMeta: { hasRouteSnapshot: true, dataVersion: 5 },
        },
        { user: { sub: "group-delete-user" }, realtime }
      )
    )
    expect(result.current.links).toHaveLength(51)

    act(() => {
      void result.current.actions.removeMany(
        groupItems.map((item) => ({ url: item.url, id: item.id }))
      )
    })

    expect(result.current.links).toHaveLength(0)
    await waitFor(() => expect(deletedChunks).toHaveLength(2))
    expect(deletedChunks.map((chunk) => chunk.length)).toEqual([50, 1])
    expect(deletedChunks.flat()).toEqual(groupItems.map((item) => item.id))
    expect(deleteRequests[0]?.headers.get("X-CSRF-Token")).toBe("csrf-token")
    expect(deleteRequests[0]?.headers.get("X-Lynvo-Expected-User-Id")).toBe(
      "user-1"
    )
    expect(deleteRequests[0]?.headers.get("X-Lynvo-Expected-Session-Id")).toBe(
      "session-1"
    )
  })

  it("keeps a later chunk hidden when an earlier chunk's refetch lands", async () => {
    const groupItems = createGroupItems(51)
    const lastId = "group-link-50"
    const lastUrl = "https://example.com/group-link-50"
    const realtimeHarness = createRealtimeHarness()
    let serverRecords = groupItems.map((item) =>
      serverRecord(item.id ?? "", { url: item.url })
    )
    let serverVersion = 5
    let deleteRequests = 0
    let releaseSecondChunk: ((response: Response) => void) | undefined
    const secondChunkResponse = new Promise<Response>((resolve) => {
      releaseSecondChunk = resolve
    })
    fetchResponses.mockImplementation(async (input: RequestInfo | URL) => {
      const path = requestUrl(input)
      if (bulkDeleteRequestPath(input) === "/api/data/links/delete-many") {
        deleteRequests += 1
        if (deleteRequests === 1) {
          // The first chunk lands on the server while the last item is still stored.
          serverRecords = [
            serverRecord(lastId, { url: lastUrl }),
            serverRecord("late-link", {
              url: "https://example.com/late-link",
            }),
          ]
          serverVersion = 6
          return respondBulkDelete({
            success: true,
            replayed: false,
            deletedLinks: 50,
            dataVersion: 6,
          })
        }
        return await secondChunkResponse
      }
      if (path === "/api/data/links") {
        return respondJson(
          { links: serverRecords },
          { "X-Lynvo-Data-Version": String(serverVersion) }
        )
      }
      throw new Error(`Unexpected request: ${path}`)
    })
    const { result } = renderHook(() =>
      useLinksWithRuntime(
        {
          initialItems: groupItems,
          initialSnapshotMeta: { hasRouteSnapshot: true, dataVersion: 5 },
        },
        {
          user: { sub: "chunk-refetch-user" },
          realtime: realtimeHarness.realtime,
        }
      )
    )
    await waitFor(() => expect(realtimeHarness.hasListener).toBe(true))

    act(() => {
      void result.current.actions.removeMany(
        groupItems.map((item) => ({ url: item.url, id: item.id }))
      )
    })
    await waitFor(() => expect(deleteRequests).toBe(2))

    act(() => {
      realtimeHarness.notify({ type: "data-changed", payload: { version: 6 } })
    })
    await waitFor(() =>
      expect(result.current.links.map((link) => link.id)).toEqual(["late-link"])
    )

    serverRecords = [
      serverRecord("late-link", { url: "https://example.com/late-link" }),
    ]
    serverVersion = 7
    await act(async () => {
      releaseSecondChunk?.(
        respondBulkDelete({
          success: true,
          replayed: false,
          deletedLinks: 1,
          dataVersion: 7,
        })
      )
    })
    await waitFor(() =>
      expect(
        fetchResponses.mock.calls.filter(
          ([path]) => String(path) === "/api/data/links"
        )
      ).toHaveLength(2)
    )
    expect(result.current.links.map((link) => link.id)).toEqual(["late-link"])
  })

  it("keeps every bulk removal hidden across realtime snapshots until the chunks settle", async () => {
    const groupItems = createGroupItems(51)
    const realtimeHarness = createRealtimeHarness()
    let serverRecords = groupItems.map((item) =>
      serverRecord(item.id ?? "", { url: item.url })
    )
    let serverVersion = 5
    let deleteRequests = 0
    const pendingDeleteResponses: Array<(response: Response) => void> = []
    fetchResponses.mockImplementation(async (input: RequestInfo | URL) => {
      const path = requestUrl(input)
      if (bulkDeleteRequestPath(input) === "/api/data/links/delete-many") {
        deleteRequests += 1
        return await new Promise<Response>((resolve) => {
          pendingDeleteResponses.push(resolve)
        })
      }
      if (path === "/api/data/links") {
        return respondJson(
          { links: serverRecords },
          { "X-Lynvo-Data-Version": String(serverVersion) }
        )
      }
      throw new Error("Unexpected request: " + path)
    })
    const { result } = renderHook(() =>
      useLinksWithRuntime(
        {
          initialItems: groupItems,
          initialSnapshotMeta: { hasRouteSnapshot: true, dataVersion: 5 },
        },
        {
          user: { sub: "bulk-delete-realtime-race-user" },
          realtime: realtimeHarness.realtime,
        }
      )
    )
    await waitFor(() => expect(realtimeHarness.hasListener).toBe(true))

    act(() => {
      void result.current.actions.removeMany(
        groupItems.map((item) => ({ url: item.url, id: item.id }))
      )
    })
    await waitFor(() => expect(deleteRequests).toBe(1))
    expect(result.current.links).toHaveLength(0)

    for (const version of [6, 7, 8]) {
      serverVersion = version
      act(() => {
        realtimeHarness.notify({ type: "data-changed", payload: { version } })
      })
      await waitFor(() => expect(result.current.dataVersion).toBe(version))
      expect(result.current.links).toHaveLength(0)
    }

    await act(async () => {
      pendingDeleteResponses[0]?.(
        respondBulkDelete({
          success: true,
          replayed: false,
          deletedLinks: 50,
          dataVersion: 9,
        })
      )
    })
    await waitFor(() => expect(deleteRequests).toBe(2))
    expect(result.current.links).toHaveLength(0)

    serverRecords = []
    serverVersion = 10
    await act(async () => {
      pendingDeleteResponses[1]?.(
        respondBulkDelete({
          success: true,
          replayed: false,
          deletedLinks: 1,
          dataVersion: 10,
        })
      )
    })
    await waitFor(() => expect(result.current.dataVersion).toBe(10))
    expect(result.current.links).toHaveLength(0)
  })

  it("shows a failed chunk's links again with an error toast", async () => {
    const groupItems = createGroupItems(51)
    const toastAdd = vi.spyOn(toast, "add")
    let serverRecords = groupItems.map((item) =>
      serverRecord(item.id ?? "", { url: item.url })
    )
    let serverVersion = 5
    let deleteRequests = 0
    fetchResponses.mockImplementation(async (input: RequestInfo | URL) => {
      const path = requestUrl(input)
      if (bulkDeleteRequestPath(input) === "/api/data/links/delete-many") {
        deleteRequests += 1
        if (deleteRequests === 1) {
          serverRecords = serverRecords.slice(50)
          serverVersion = 6
          return respondBulkDelete({
            success: true,
            replayed: false,
            deletedLinks: 50,
            dataVersion: 6,
          })
        }
        return respondBulkDelete({
          success: false,
          replayed: false,
          deletedLinks: 0,
          dataVersion: 6,
        })
      }
      if (path === "/api/data/links") {
        return respondJson(
          { links: serverRecords },
          { "X-Lynvo-Data-Version": String(serverVersion) }
        )
      }
      throw new Error(`Unexpected request: ${path}`)
    })
    const { result } = renderHook(() =>
      useLinksWithRuntime(
        {
          initialItems: groupItems,
          initialSnapshotMeta: { hasRouteSnapshot: true, dataVersion: 5 },
        },
        { user: { sub: "failed-chunk-user" }, realtime }
      )
    )

    act(() => {
      void result.current.actions.removeMany(
        groupItems.map((item) => ({ url: item.url, id: item.id }))
      )
    })

    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Couldn’t remove the links" })
      )
    )
    await waitFor(() =>
      expect(result.current.links.map((link) => link.id)).toEqual([
        "group-link-50",
      ])
    )
    toastAdd.mockRestore()
  })
})
