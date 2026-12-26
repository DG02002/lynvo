import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { toast } from "~/components/ui/toast"
import { createCredentialRequiredSuggestion } from "~/features/links/plugin-domain-suggestion"
import {
  dismissPluginDomainSuggestion,
  shouldOfferPluginDomainSuggestion,
} from "~/features/links/saved-link-interaction"
import type { LinkViewItem } from "~/features/links/types"
import { useSaveActions } from "~/features/links/use-link-actions/save-actions"
import { client } from "~/lib/api/client"
import { showErrorToast } from "~/lib/toast-notifications"

describe("useSaveActions", () => {
  afterEach(() => {
    sessionStorage.clear()
    vi.restoreAllMocks()
  })

  it("offers the domain password for PASSWORD_REQUIRED extraction failures", () => {
    const suggestion = createCredentialRequiredSuggestion({
      id: "password-link",
      url: "https://index.example.com/fallback?id=folder",
      timestamp: 1,
      metadata: {
        schemaVersion: 3,
        source: {
          pluginId: "example-drive-index",
          sourceName: "Example Drive Index",
          pluginServerId: "lynvo:dev.lynvo.plugin-server",
          sourceCredentialKind: "domain-password",
        },
        extraction: { extractedLinks: [] },
        playback: { openedUrls: [] },
        debugLog: [
          { at: 1, outcome: "failed", errorCode: "PASSWORD_REQUIRED" },
        ],
      },
      extractionStatus: {
        state: "failed",
        error: "Set up this source to load the link.",
      },
    })

    expect(suggestion).toMatchObject({
      domain: "index.example.com",
      pluginId: "example-drive-index",
      requiredCredentialKind: "domain-password",
      retryUrl: "https://index.example.com/fallback?id=folder",
    })
  })

  it("keeps a Plugin Domain suggestion open when adding it fails", async () => {
    const listDomains = vi
      .spyOn(client.pluginDomains, "list")
      .mockResolvedValue([])
    const createDomain = vi
      .spyOn(client.pluginDomains, "create")
      .mockRejectedValue(new Error("unavailable"))
    const createActions = (links: Array<LinkViewItem>) =>
      useSaveActions({
        url: "https://index.example.com/0:/Movies/",
        links,
        addLink: vi.fn(async () => ({ kind: "saved" as const, id: "link-1" })),
        enqueueLink: vi.fn(async () => ({
          kind: "saved" as const,
          id: "link-1",
        })),
        updateLinks: vi.fn(),
        openSelectionDialog: vi.fn(),
        setExtractionPreview: vi.fn(),
        closeSelectionDialog: vi.fn(),
        selectionDialogState: {
          open: false,
          links: [],
          meta: {},
          originalUrl: "",
        },
        setError: vi.fn(),
        setCurrentUrl: vi.fn(),
        setHighlightedId: vi.fn(),
        retryLink: vi.fn(async () => {}),
      })
    const { result, rerender } = renderHook(
      ({ links }: { links: Array<LinkViewItem> }) => createActions(links),
      { initialProps: { links: Array<LinkViewItem>() } }
    )

    await act(async () => {
      await result.current.handleSave()
    })
    rerender({
      links: [
        {
          id: "link-1",
          url: "https://index.example.com/0:/Movies/",
          timestamp: 1,
          metadata: {
            schemaVersion: 3,
            source: {
              pluginId: "example-drive-index",
              pluginName: "Example Drive Index",
              pluginServerId: "lynvo:dev.lynvo.plugin-server",
              sourceCredentialKind: "domain-password",
            },
            extraction: { extractedLinks: [] },
            playback: { openedUrls: [] },
          },
          extractionStatus: { state: "complete" },
        },
      ],
    })
    await waitFor(() =>
      expect(result.current.pluginDomainDialog.suggestion).not.toBeNull()
    )

    await act(async () => {
      await result.current.pluginDomainDialog.add()
    })

    expect(createDomain).toHaveBeenCalledOnce()
    expect(result.current.pluginDomainDialog.suggestion).toMatchObject({
      domain: "index.example.com",
      pluginId: "example-drive-index",
    })

    listDomains.mockRestore()
    createDomain.mockRestore()
  })

  it("clears a dismissed Plugin Domain after adding it successfully", async () => {
    const listDomains = vi
      .spyOn(client.pluginDomains, "list")
      .mockResolvedValue([])
    const createDomain = vi
      .spyOn(client.pluginDomains, "create")
      .mockResolvedValue({ success: true, dataVersion: 1 })
    const createActions = (links: Array<LinkViewItem>) =>
      useSaveActions({
        url: "https://index.example.com/0:/Movies/",
        links,
        addLink: vi.fn(async () => ({ kind: "saved" as const, id: "link-2" })),
        enqueueLink: vi.fn(async () => ({
          kind: "saved" as const,
          id: "link-2",
        })),
        updateLinks: vi.fn(),
        openSelectionDialog: vi.fn(),
        setExtractionPreview: vi.fn(),
        closeSelectionDialog: vi.fn(),
        selectionDialogState: {
          open: false,
          links: [],
          meta: {},
          originalUrl: "",
        },
        setError: vi.fn(),
        setCurrentUrl: vi.fn(),
        setHighlightedId: vi.fn(),
        retryLink: vi.fn(async () => {}),
      })
    const { result, rerender } = renderHook(
      ({ links }: { links: Array<LinkViewItem> }) => createActions(links),
      { initialProps: { links: Array<LinkViewItem>() } }
    )

    await act(async () => {
      await result.current.handleSave()
    })
    const completedLink: LinkViewItem = {
      id: "link-2",
      url: "https://index.example.com/0:/Movies/",
      timestamp: 1,
      metadata: {
        schemaVersion: 3,
        source: {
          pluginId: "example-drive-index",
          pluginName: "Example Drive Index",
          pluginServerId: "lynvo:dev.lynvo.plugin-server",
          sourceCredentialKind: "domain-password",
        },
        extraction: { extractedLinks: [] },
        playback: { openedUrls: [] },
      },
      extractionStatus: { state: "complete" },
    }
    rerender({ links: [completedLink] })
    await waitFor(() =>
      expect(result.current.pluginDomainDialog.suggestion).not.toBeNull()
    )

    const { suggestion } = result.current.pluginDomainDialog
    if (!suggestion) {
      throw new Error("expected a Plugin Domain suggestion")
    }
    dismissPluginDomainSuggestion(suggestion)
    await act(async () => {
      await result.current.pluginDomainDialog.add()
    })

    expect(createDomain).toHaveBeenCalledOnce()
    await expect(
      shouldOfferPluginDomainSuggestion(suggestion, async () => [])
    ).resolves.toEqual(suggestion)

    listDomains.mockRestore()
    createDomain.mockRestore()
  })

  it("asks for credentials when a queued save fails sign-in, then retries it", async () => {
    vi.spyOn(client.pluginDomains, "list").mockResolvedValue([])
    const createDomain = vi
      .spyOn(client.pluginDomains, "create")
      .mockResolvedValue({ success: true, dataVersion: 1 })
    const toastAdd = vi.spyOn(toast, "add")
    const retryLink = vi.fn(async () => {})
    const savedUrl = "https://index.example.com/fallback?id=folder"
    const { result, rerender } = renderHook(
      ({ links }: { links: Array<LinkViewItem> }) =>
        useSaveActions({
          url: savedUrl,
          links,
          addLink: vi.fn(async () => ({
            kind: "saved" as const,
            id: "link-auth",
          })),
          enqueueLink: vi.fn(async () => ({
            kind: "saved" as const,
            id: "link-auth",
          })),
          updateLinks: vi.fn(),
          openSelectionDialog: vi.fn(),
          setExtractionPreview: vi.fn(),
          closeSelectionDialog: vi.fn(),
          selectionDialogState: {
            open: false,
            links: [],
            meta: {},
            originalUrl: "",
          },
          setError: vi.fn(),
          setCurrentUrl: vi.fn(),
          setHighlightedId: vi.fn(),
          retryLink,
        }),
      { initialProps: { links: Array<LinkViewItem>() } }
    )

    await act(async () => {
      await result.current.handleSave()
    })
    rerender({
      links: [
        {
          id: "link-auth",
          url: savedUrl,
          timestamp: 1,
          metadata: {
            schemaVersion: 3,
            source: {
              pluginId: "example-drive-index",
              sourceName: "Example Drive Index",
              pluginServerId: "lynvo:dev.lynvo.plugin-server",
              sourceCredentialKind: "http-basic",
            },
            extraction: { extractedLinks: [] },
            playback: { openedUrls: [] },
            debugLog: [
              { at: 1, outcome: "failed", errorCode: "AUTH_REQUIRED" },
            ],
          },
          extractionStatus: {
            state: "failed",
            error: "Set up this source to load the link.",
          },
        },
      ],
    })
    await waitFor(() =>
      expect(result.current.pluginDomainDialog.suggestion).toMatchObject({
        domain: "index.example.com",
        pluginName: "Example Drive Index",
        requiredCredentialKind: "http-basic",
      })
    )
    expect(toastAdd).not.toHaveBeenCalled()

    await act(async () => {
      await result.current.pluginDomainDialog.add({
        username: "source-user",
        password: "source-secret",
      })
    })

    expect(createDomain).toHaveBeenCalledWith({
      payload: expect.objectContaining({
        domain: "index.example.com",
        pluginId: "example-drive-index",
        username: "source-user",
        password: "source-secret",
      }),
    })
    expect(retryLink).toHaveBeenCalledWith(savedUrl)
  })

  it("does not celebrate at enqueue time and confirms a failed queued save with feedback", async () => {
    const toastAdd = vi.spyOn(toast, "add")
    const vibrate = vi.fn()
    Object.defineProperty(navigator, "vibrate", {
      value: vibrate,
      configurable: true,
    })
    const setHighlightedId = vi.fn()
    const createActions = (links: Array<LinkViewItem>) =>
      useSaveActions({
        url: "https://index.example.com/0:/Movies/",
        links,
        addLink: vi.fn(async () => ({
          kind: "saved" as const,
          id: "link-fail",
        })),
        enqueueLink: vi.fn(async () => ({
          kind: "saved" as const,
          id: "link-fail",
        })),
        updateLinks: vi.fn(),
        openSelectionDialog: vi.fn(),
        setExtractionPreview: vi.fn(),
        closeSelectionDialog: vi.fn(),
        selectionDialogState: {
          open: false,
          links: [],
          meta: {},
          originalUrl: "",
        },
        setError: vi.fn(),
        setCurrentUrl: vi.fn(),
        setHighlightedId,
        retryLink: vi.fn(async () => {}),
      })
    const { result, rerender } = renderHook(
      ({ links }: { links: Array<LinkViewItem> }) => createActions(links),
      { initialProps: { links: Array<LinkViewItem>() } }
    )

    await act(async () => {
      await result.current.handleSave()
    })

    // Enqueueing is not the outcome: no success buzz until the queue
    // settles, only the tap acknowledgment.
    expect(vibrate).toHaveBeenCalledTimes(1)
    expect(vibrate).toHaveBeenCalledWith(4)

    rerender({
      links: [
        {
          id: "link-fail",
          url: "https://index.example.com/0:/Movies/",
          timestamp: 1,
          metadata: {
            schemaVersion: 3,
            source: {},
            extraction: { extractedLinks: [] },
            playback: { openedUrls: [] },
          },
          extractionStatus: { state: "failed", error: "Source unavailable" },
        },
      ],
    })
    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "error",
          title: "Couldn’t load the saved link",
          description: "Source unavailable",
        })
      )
    )

    expect(vibrate).toHaveBeenLastCalledWith([70, 60, 70])
    // The highlight is refreshed at the completion moment, not only at
    // enqueue time.
    expect(setHighlightedId).toHaveBeenLastCalledWith("link-fail")
  })

  it("clears the duplicate message once the existing Saved link is removed", async () => {
    const url = "https://index.example.com/fallback?id=folder"
    const existingLink: LinkViewItem = {
      id: "existing-link",
      url,
      timestamp: 1,
      metadata: {
        schemaVersion: 3,
        source: {},
        extraction: { extractedLinks: [] },
        playback: { openedUrls: [] },
        debugLog: [],
      },
    }
    const setError = vi.fn()
    const { result, rerender } = renderHook(
      ({ links }: { links: Array<LinkViewItem> }) =>
        useSaveActions({
          url,
          links,
          addLink: vi.fn(async () => ({
            kind: "saved" as const,
            id: "link-1",
          })),
          enqueueLink: vi.fn(async () => ({
            kind: "saved" as const,
            id: "link-1",
          })),
          updateLinks: vi.fn(),
          openSelectionDialog: vi.fn(),
          setExtractionPreview: vi.fn(),
          closeSelectionDialog: vi.fn(),
          selectionDialogState: {
            open: false,
            links: [],
            meta: {},
            originalUrl: "",
          },
          setError,
          setCurrentUrl: vi.fn(),
          setHighlightedId: vi.fn(),
          retryLink: vi.fn(async () => {}),
        }),
      { initialProps: { links: [existingLink] } }
    )

    await act(async () => {
      await result.current.handleSave()
    })
    expect(setError).toHaveBeenLastCalledWith({ kind: "duplicate" })

    rerender({ links: [] })

    expect(setError).toHaveBeenLastCalledWith(null)
  })

  it("shows one toast for a failed write without setting the inline error", async () => {
    const toastAdd = vi.spyOn(toast, "add")
    const setError = vi.fn()
    const cause = new Error("offline")
    const enqueueLink = vi.fn(async () => {
      showErrorToast({
        title: "Couldn’t save the link",
        description: "The link couldn’t be saved right now. Try again.",
      })
      return { kind: "failed" as const, cause }
    })
    const { result } = renderHook(() =>
      useSaveActions({
        url: "https://example.com/shows",
        links: [],
        addLink: vi.fn(async () => ({ kind: "saved" as const, id: "unused" })),
        enqueueLink,
        updateLinks: vi.fn(),
        openSelectionDialog: vi.fn(),
        setExtractionPreview: vi.fn(),
        closeSelectionDialog: vi.fn(),
        selectionDialogState: {
          open: false,
          links: [],
          meta: {},
          originalUrl: "",
        },
        setError,
        setCurrentUrl: vi.fn(),
        setHighlightedId: vi.fn(),
        retryLink: vi.fn(async () => {}),
      })
    )

    await act(async () => {
      await result.current.handleSave()
    })

    expect(toastAdd).toHaveBeenCalledOnce()
    expect(setError).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: "generic" })
    )
  })

  it("shows one toast when confirming a selection write fails", async () => {
    const toastAdd = vi.spyOn(toast, "add")
    const setError = vi.fn()
    const addLink = vi.fn(async () => {
      showErrorToast({
        title: "Couldn’t save the link",
        description: "The link couldn’t be saved right now. Try again.",
      })
      return { kind: "failed" as const, cause: new Error("offline") }
    })
    const { result } = renderHook(() =>
      useSaveActions({
        url: "https://example.com/shows",
        links: [],
        addLink,
        enqueueLink: vi.fn(async () => ({
          kind: "saved" as const,
          id: "unused",
        })),
        updateLinks: vi.fn(),
        openSelectionDialog: vi.fn(),
        setExtractionPreview: vi.fn(),
        closeSelectionDialog: vi.fn(),
        selectionDialogState: {
          open: true,
          links: [
            {
              id: "episode",
              mediaNodeKind: "playable",
              label: "Episode",
              url: "https://example.com/1",
            },
          ],
          meta: { title: "Shows" },
          originalUrl: "https://example.com/shows",
        },
        setError,
        setCurrentUrl: vi.fn(),
        setHighlightedId: vi.fn(),
        retryLink: vi.fn(async () => {}),
      })
    )

    await act(async () => {
      await result.current.confirmSelection([
        {
          id: "episode",
          mediaNodeKind: "playable",
          label: "Episode",
          url: "https://example.com/1",
        },
      ])
    })

    expect(addLink).toHaveBeenCalledOnce()
    expect(toastAdd).toHaveBeenCalledOnce()
    expect(setError).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: "generic" })
    )
  })
})
