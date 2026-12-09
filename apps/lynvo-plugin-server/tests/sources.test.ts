import {
  ProtocolError,
  toProtocolErrorResponse,
} from "@dg02002/lynvo-plugin-server-protocol"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  BHADOO_REVERSE_ENVELOPE_PREFIX_CHARACTER_COUNT,
  BHADOO_REVERSE_ENVELOPE_SUFFIX_CHARACTER_COUNT,
  UPSTREAM_RESPONSE_BYTE_LIMIT,
} from "../src/constants"
import { LYNVO_PLUGIN_CATALOG } from "../src/plugin-catalog"
import {
  createBhadooNodes,
  extractBhadooGoogleDriveIndex,
  formatBhadooFileSize,
  getBhadooPathFilename,
  type BhadooGoogleDriveListResponse,
} from "../src/sources/bhadoo-google-drive-index"
import { extractDirectMedia } from "../src/sources/direct-media"
import {
  createGoogleDriveDownloadUrl,
  createGoogleDrivePublicFolderNodes,
  extractGoogleDriveFolderId,
  extractGoogleDriveFileId,
  extractGoogleDrivePublicFile,
  extractGoogleDrivePublicFolder,
  fetchGoogleDrivePublicFileMetadata,
  parseGoogleDrivePublicFolderItems,
} from "../src/sources/google-drive-public-files"
import {
  createOneDriveNodes,
  extractOneDriveIndex,
} from "../src/sources/onedrive-index"
import { fetchValidatedUpstream } from "../src/upstream-response"

afterEach(() => vi.restoreAllMocks())

type FetchCall = Parameters<typeof fetch>

/** Read the URL a recorded fetch call names. */
const calledUrl = (call: FetchCall | undefined): string => {
  const input = call?.[0]
  if (input === undefined) {
    throw new Error("Expected a recorded fetch call")
  }
  if (input instanceof Request) {
    return input.url
  }
  return input instanceof URL ? input.href : input
}

/** Parse a JSON string body from a recorded fetch call. */
const calledJsonBody = (call: FetchCall | undefined) => {
  const body = call?.[1]?.body
  if (body === null || body === undefined) {
    throw new Error("Expected a JSON string fetch body")
  }
  // SAFETY: source adapters serialize their JSON request bodies as strings.
  const jsonBody = body as string
  return JSON.parse(jsonBody)
}

const createBhadooReverseEnvelope = (
  response: BhadooGoogleDriveListResponse
): string => {
  const wrappedResponse = `${"p".repeat(
    BHADOO_REVERSE_ENVELOPE_PREFIX_CHARACTER_COUNT
  )}${btoa(JSON.stringify(response))}${"s".repeat(
    BHADOO_REVERSE_ENVELOPE_SUFFIX_CHARACTER_COUNT
  )}`
  return wrappedResponse.split("").toReversed().join("")
}

describe("Validated upstream requests", () => {
  it.each([301, 302, 303])(
    "cancels every redirect body and converts a POST to GET after %s",
    async (status) => {
      const firstRedirectResponse = new Response("first redirect body", {
        status: 307,
        headers: { Location: "https://media.example/intermediate" },
      })
      const secondRedirectResponse = new Response("second redirect body", {
        status,
        headers: { Location: "https://other.example/final" },
      })
      const firstCancel = vi.spyOn(firstRedirectResponse.body!, "cancel")
      const secondCancel = vi.spyOn(secondRedirectResponse.body!, "cancel")
      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(firstRedirectResponse)
        .mockResolvedValueOnce(secondRedirectResponse)
        .mockResolvedValueOnce(new Response("final body"))

      await expect(
        fetchValidatedUpstream("https://media.example/start", {
          method: "POST",
          headers: {
            Authorization: "Basic secret",
            "Content-Encoding": "gzip",
            "Content-Language": "en",
            "Content-Location": "/upload",
            "Content-Type": "application/json",
            "od-protected-token": "hashed-password",
            "X-Request-Id": "request-1",
          },
          body: "request body",
        })
      ).resolves.toMatchObject({ status: 200 })

      expect(firstCancel).toHaveBeenCalledOnce()
      expect(secondCancel).toHaveBeenCalledOnce()
      expect(fetchSpy).toHaveBeenCalledTimes(3)
      expect(fetchSpy.mock.calls[1]?.[1]).toMatchObject({
        method: "POST",
        body: "request body",
        redirect: "manual",
      })
      const intermediateHeaders = new Headers(
        fetchSpy.mock.calls[1]?.[1]?.headers
      )
      expect(intermediateHeaders.get("Authorization")).toBe("Basic secret")
      expect(intermediateHeaders.get("od-protected-token")).toBe(
        "hashed-password"
      )
      expect(fetchSpy.mock.calls[2]?.[1]).toMatchObject({
        method: "GET",
        body: null,
        redirect: "manual",
      })
      const finalHeaders = new Headers(fetchSpy.mock.calls[2]?.[1]?.headers)
      expect(finalHeaders.get("X-Request-Id")).toBe("request-1")
      for (const headerName of [
        "Authorization",
        "Content-Encoding",
        "Content-Language",
        "Content-Location",
        "Content-Type",
        "od-protected-token",
      ]) {
        expect(finalHeaders.has(headerName)).toBe(false)
      }
    }
  )

  it("strips credentials on cross-origin redirects without rewriting GET", async () => {
    const redirectResponse = new Response("redirect body", {
      status: 307,
      headers: { Location: "https://other.example/final" },
    })
    const cancel = vi.spyOn(redirectResponse.body!, "cancel")
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(redirectResponse)
      .mockResolvedValueOnce(new Response("final body"))

    await expect(
      fetchValidatedUpstream("https://media.example/start", {
        method: "GET",
        headers: {
          Authorization: "Basic secret",
          Cookie: "session=fixture-session",
          "od-protected-token": "hashed-password",
          "X-Request-Id": "request-2",
        },
      })
    ).resolves.toMatchObject({ status: 200 })

    expect(cancel).toHaveBeenCalledOnce()
    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(fetchSpy.mock.calls[1]?.[1]).toMatchObject({
      method: "GET",
      redirect: "manual",
    })
    const finalHeaders = new Headers(fetchSpy.mock.calls[1]?.[1]?.headers)
    expect(finalHeaders.get("X-Request-Id")).toBe("request-2")
    expect(finalHeaders.has("Authorization")).toBe(false)
    expect(finalHeaders.has("Cookie")).toBe(false)
    expect(finalHeaders.has("od-protected-token")).toBe(false)
  })
})

describe("Direct Media source adapter", () => {
  const plugin = LYNVO_PLUGIN_CATALOG.find(
    (candidate) => candidate.id === "direct-media"
  )!

  it("returns playable metadata when an upstream honors the range probe", async () => {
    const upstreamResponse = new Response(new Uint8Array([0]), {
      status: 206,
      headers: {
        "Content-Type": "video/mp4",
        "Content-Disposition": 'attachment; filename="example-video.mp4"',
        "Content-Range": "bytes 0-0/1105713",
      },
    })
    const cancel = vi.spyOn(upstreamResponse.body!, "cancel")
    vi.spyOn(globalThis, "fetch").mockResolvedValue(upstreamResponse)

    const result = await extractDirectMedia({
      request: {
        input: {
          kind: "source",
          sourceUrl: "https://media.example/example-video.mp4",
        },
      },
      targetUrl: "https://media.example/example-video.mp4",
      plugin,
      publicAssetOrigin: "https://lynvo.example",
    })

    expect(result).toMatchObject({
      plugin: { pluginId: "direct-media", pluginName: "Direct Media" },
      nodes: [
        {
          kind: "playable",
          label: "example-video.mp4",
          url: "https://media.example/example-video.mp4",
          size: "1.05 MB",
          status: "up",
          rangeRequest: "supported",
        },
      ],
    })
    expect(cancel).toHaveBeenCalledOnce()
  })

  it("prefers extended UTF-8 Content-Disposition filenames", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(new Uint8Array([0]), {
        status: 206,
        headers: {
          "Content-Type": "video/mp4",
          "Content-Disposition":
            "attachment; filename=\"fallback.mp4\"; filename*=UTF-8'en'%E2%9C%93%20clip.mp4",
          "Content-Range": "bytes 0-0/1",
        },
      })
    )

    const result = await extractDirectMedia({
      request: {
        input: {
          kind: "source",
          sourceUrl: "https://media.example/video.mp4",
        },
      },
      targetUrl: "https://media.example/video.mp4",
      plugin,
    })

    expect(result.nodes[0]).toMatchObject({ label: "✓ clip.mp4" })
  })

  it("keeps exhausted transient probe failures retryable", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 503 }))

    await expect(
      extractDirectMedia({
        request: {
          input: {
            kind: "source",
            sourceUrl: "https://media.example/video.mp4",
          },
        },
        targetUrl: "https://media.example/video.mp4",
        plugin: { ...plugin, retry: { maxRetries: 2, delayMs: 0 } },
      })
    ).rejects.toMatchObject({
      code: "TEMPORARY_FAILURE",
      message: "Direct Media upstream request failed (503).",
    })

    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })

  it("marks ignored ranges unsupported and preserves signed URL expiry", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(new Uint8Array([0]), {
        status: 200,
        headers: {
          "Content-Type": "video/mp4",
          "Content-Length": "1105713",
        },
      })
    )

    const result = await extractDirectMedia({
      request: {
        input: {
          kind: "source",
          sourceUrl: "https://media.example/video.mp4?Expires=1798761600",
        },
      },
      targetUrl: "https://media.example/video.mp4?Expires=1798761600",
      plugin,
    })

    expect(result.nodes[0]).toMatchObject({
      rangeRequest: "unsupported",
      size: "1.05 MB",
      expiry: 1_798_761_600_000,
      expirySource: "signed-url",
    })
  })

  it("treats a short past-looking Expires value as a duration", async () => {
    const now = 1_800_000_000_000
    vi.spyOn(Date, "now").mockReturnValue(now)
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(new Uint8Array([0]), {
        status: 206,
        headers: {
          "Content-Type": "video/mp4",
          "Content-Range": "bytes 0-0/1105713",
        },
      })
    )

    const result = await extractDirectMedia({
      request: {
        input: {
          kind: "source",
          sourceUrl: "https://media.example/video.mp4?Expires=3600",
        },
      },
      targetUrl: "https://media.example/video.mp4?Expires=3600",
      plugin,
    })

    expect(result.nodes[0]).toMatchObject({
      expiry: now + 3_600_000,
      expirySource: "signed-url",
    })
  })

  it("drops an old absolute Expires value that is not a plausible duration", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(new Uint8Array([0]), {
        status: 206,
        headers: {
          "Content-Type": "video/mp4",
          "Content-Range": "bytes 0-0/1105713",
        },
      })
    )

    const result = await extractDirectMedia({
      request: {
        input: {
          kind: "source",
          sourceUrl: "https://media.example/video.mp4?Expires=1000000000",
        },
      },
      targetUrl: "https://media.example/video.mp4?Expires=1000000000",
      plugin,
    })

    expect(result.nodes[0]).not.toHaveProperty("expiry")
    expect(result.nodes[0]).not.toHaveProperty("expirySource")
  })

  it("rejects non-media files served as generic binary content", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(new Uint8Array([0]), {
        status: 200,
        headers: {
          "Content-Type": "application/octet-stream",
          "Content-Disposition": 'attachment; filename="archive.zip"',
        },
      })
    )

    await expect(
      extractDirectMedia({
        request: {
          input: {
            kind: "source",
            sourceUrl: "https://media.example/archive.zip",
          },
        },
        targetUrl: "https://media.example/archive.zip",
        plugin,
      })
    ).rejects.toMatchObject({ code: "UNSUPPORTED_URL" })
  })

  it("maps malformed percent-encoded paths to unsupported URLs", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(new Uint8Array([0]), {
        status: 206,
        headers: {
          "Content-Type": "video/mp4",
          "Content-Range": "bytes 0-0/1",
        },
      })
    )

    await expect(
      extractDirectMedia({
        request: {
          input: {
            kind: "source",
            sourceUrl: "https://media.example/video%.mp4",
          },
        },
        targetUrl: "https://media.example/video%.mp4",
        plugin,
      })
    ).rejects.toMatchObject({ code: "UNSUPPORTED_URL" })
  })
})

describe("Bhadoo source adapter", () => {
  const [plugin] = LYNVO_PLUGIN_CATALOG
  const extractCredentialedFolder = (
    targetUrl = "https://index.example/fallback?id=folder"
  ) =>
    extractBhadooGoogleDriveIndex({
      request: {
        input: { kind: "source", sourceUrl: targetUrl },
        basicAuth: { username: "viewer", password: "fixture-password" },
      },
      targetUrl,
      plugin,
    })

  it("extracts a Bhadoo download endpoint as direct media", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(new Uint8Array([0]), {
        status: 206,
        headers: {
          "Content-Type": "video/x-matroska",
          "Content-Disposition":
            'attachment; filename="Sample.Movie.2016.1080p.mkv"',
          "Content-Range": "bytes 0-0/3912361197",
        },
      })
    )

    const result = await extractBhadooGoogleDriveIndex({
      request: {
        input: {
          kind: "source",
          sourceUrl: "https://drive.example/download.aspx?file=signed",
        },
      },
      targetUrl: "https://drive.example/download.aspx?file=signed",
      plugin,
      publicAssetOrigin: "https://lynvo.example",
    })

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(fetchSpy.mock.calls[0]?.[1]).toMatchObject({
      headers: {
        "Accept-Encoding": "identity",
        Range: "bytes=0-0",
      },
    })
    expect(result.nodes).toEqual([
      expect.objectContaining({
        kind: "playable",
        label: "Sample.Movie.2016.1080p.mkv",
        rangeRequest: "supported",
        size: "3.64 GB",
      }),
    ])
  })

  it("maps folders and playable files to protocol-native nodes", () => {
    const nodes = createBhadooNodes(
      [
        {
          id: "folder-1",
          name: "Folder % 1",
          mimeType: "application/vnd.google-apps.folder",
        },
        {
          id: "file-1",
          name: "playable-item.mkv",
          mimeType: "video/x-matroska",
          size: "492077810",
          link: "/download.aspx?file=signed",
        },
        { id: "image-1", name: "poster.jpg", mimeType: "image/jpeg" },
        {
          id: "file-2",
          name: "raw % video.mkv",
          mimeType: "video/x-matroska",
        },
      ],
      new URL("https://drive.example/0:/Collections/")
    )
    expect(nodes).toMatchObject([
      {
        kind: "resolvable",
        label: "Folder % 1",
        nodeUrl: "https://drive.example/0:/Collections/Folder%20%25%201/",
        resolutionKind: "folder",
      },
      {
        kind: "playable",
        label: "playable-item.mkv",
        size: "469.28 MB",
        rangeRequest: "unknown",
      },
      {
        kind: "playable",
        label: "raw % video.mkv",
        url: "https://drive.example/0:/Collections/raw%20%25%20video.mkv",
        rangeRequest: "unknown",
      },
    ])
    expect(formatBhadooFileSize("492077810")).toBe("469.28 MB")
  })

  it("maps malformed percent-encoded paths to unsupported URLs", () => {
    expect(() =>
      getBhadooPathFilename("https://drive.example/0:/bad%/")
    ).toThrowError(expect.objectContaining({ code: "UNSUPPORTED_URL" }))
  })

  it("extracts fallback folders through the listing API without an item request", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      Response.json({
        nextPageToken: null,
        curPageIndex: 0,
        data: {
          files: [
            {
              id: "child-folder",
              name: "Season 1",
              mimeType: "application/vnd.google-apps.folder",
            },
            {
              id: "video-file",
              name: "episode-01.mkv",
              mimeType: "video/x-matroska",
              size: "492077810",
              link: "/download.aspx?file=signed",
            },
          ],
        },
      })
    )

    const targetUrl = "https://index.example/fallback?id=encoded-folder-token&"
    const result = await extractBhadooGoogleDriveIndex({
      request: {
        input: { kind: "source", sourceUrl: targetUrl },
      },
      targetUrl,
      plugin,
      publicAssetOrigin: "https://lynvo.example",
    })

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [calledRequest] = fetchSpy.mock.calls
    expect(calledUrl(calledRequest)).toBe("https://index.example/0:fallback")
    expect(calledRequest?.[1]).toMatchObject({
      method: "POST",
      headers: { "Content-Type": "application/json" },
    })
    expect(calledJsonBody(calledRequest)).toEqual({
      id: "encoded-folder-token",
      type: "folder",
      password: "",
      page_token: "",
      page_index: 0,
    })
    expect(result.nodes).toMatchObject([
      {
        kind: "resolvable",
        label: "Season 1",
        nodeUrl: "https://index.example/fallback?id=child-folder",
      },
      {
        kind: "playable",
        label: "episode-01.mkv",
        url: "https://index.example/download.aspx?file=signed",
      },
    ])
    expect(result.plugin.pageTitle).toBeUndefined()
  })

  it("lists fallback folders when the index rejects item requests for folder ids", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (...call) => {
        const body = calledJsonBody(call)
        if (Object.keys(body).join() === "id") {
          return new Response("Internal Server Error", { status: 500 })
        }
        return Response.json({
          nextPageToken: null,
          curPageIndex: 0,
          data: {
            files: [
              {
                id: "child-folder",
                name: "Season 1",
                mimeType: "application/vnd.google-apps.folder",
              },
              {
                id: "video-file",
                name: "episode-01.mkv",
                mimeType: "video/x-matroska",
                link: "/download.aspx?file=signed",
              },
            ],
          },
        })
      })

    const targetUrl = "https://index.example/fallback?id=encoded-folder-token"
    const result = await extractBhadooGoogleDriveIndex({
      request: {
        input: { kind: "source", sourceUrl: targetUrl },
      },
      targetUrl,
      plugin,
      publicAssetOrigin: "https://lynvo.example",
    })

    expect(fetchSpy.mock.calls.map(calledJsonBody)).toEqual([
      {
        id: "encoded-folder-token",
        type: "folder",
        password: "",
        page_token: "",
        page_index: 0,
      },
    ])
    expect(result.plugin.pageTitle).toBeUndefined()
    expect(result.nodes).toMatchObject([
      {
        kind: "resolvable",
        label: "Season 1",
        nodeUrl: "https://index.example/fallback?id=child-folder",
      },
      {
        kind: "playable",
        label: "episode-01.mkv",
        url: "https://index.example/download.aspx?file=signed",
      },
    ])
  })

  it("extracts fallback file views through the fallback API", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({
        id: "video-file",
        name: "episode-01.mkv",
        mimeType: "video/x-matroska",
        size: "492077810",
        link: "/download.aspx?file=signed",
      })
    )

    const targetUrl =
      "https://index.example/fallback?id=encoded-file-token&a=view"
    const result = await extractBhadooGoogleDriveIndex({
      request: {
        input: { kind: "source", sourceUrl: targetUrl },
      },
      targetUrl,
      plugin,
      publicAssetOrigin: "https://lynvo.example",
    })

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [calledRequest] = fetchSpy.mock.calls
    expect(calledUrl(calledRequest)).toBe("https://index.example/0:fallback")
    expect(calledJsonBody(calledRequest)).toEqual({
      id: "encoded-file-token",
    })
    expect(result.nodes).toMatchObject([
      {
        kind: "playable",
        label: "episode-01.mkv",
        url: "https://index.example/download.aspx?file=signed",
      },
    ])
  })

  it("forwards structured HTTP Basic Auth without URL credentials", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({
        nextPageToken: null,
        curPageIndex: 0,
        data: { files: [] },
      })
    )
    await extractBhadooGoogleDriveIndex({
      request: {
        input: { kind: "source", sourceUrl: "https://drive.example/0:/" },
        basicAuth: { username: "viewer", password: "secret" },
      },
      targetUrl: "https://drive.example/0:/",
      plugin,
      publicAssetOrigin: "https://lynvo.example",
    })
    const [calledRequest] = fetchSpy.mock.calls
    expect(calledUrl(calledRequest)).toBe("https://drive.example/0:/")
    expect(calledRequest[1]?.headers).toMatchObject({
      Authorization: `Basic ${btoa("viewer:secret")}`,
    })
  })

  it("uses a Bhadoo form session for fallback listing requests", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ ok: false }, { status: 401 }))
      .mockResolvedValueOnce(
        new Response('<form id="login-form"></form>', {
          status: 401,
          headers: { "Content-Type": "text/html" },
        })
      )
      .mockResolvedValueOnce(
        Response.json(
          { ok: true },
          {
            headers: {
              "Set-Cookie": "session=fixture-session; Path=/; HttpOnly",
            },
          }
        )
      )
      .mockResolvedValueOnce(
        Response.json({
          nextPageToken: null,
          curPageIndex: 0,
          data: {
            files: [
              {
                id: "file",
                name: "episode.mkv",
                mimeType: "video/x-matroska",
                link: "/download.aspx?file=fixture",
              },
            ],
          },
        })
      )
    const targetUrl = "https://index.example/fallback?id=folder"
    const result = await extractBhadooGoogleDriveIndex({
      request: {
        input: { kind: "source", sourceUrl: targetUrl },
        basicAuth: { username: "viewer", password: "fixture-password" },
      },
      targetUrl,
      plugin,
    })

    expect(fetchSpy.mock.calls.map(calledUrl)).toEqual([
      "https://index.example/0:fallback",
      "https://index.example/login",
      "https://index.example/login",
      "https://index.example/0:fallback",
    ])
    const loginBody = fetchSpy.mock.calls[2]?.[1]?.body
    expect(loginBody).toEqual(
      new URLSearchParams({ username: "viewer", password: "fixture-password" })
    )
    for (const [, init] of fetchSpy.mock.calls.slice(3)) {
      const headers = new Headers(init?.headers)
      expect(headers.get("Cookie")).toBe("session=fixture-session")
      expect(headers.has("Authorization")).toBe(false)
    }
    expect(result.plugin.pageTitle).toBeUndefined()
    expect(result.nodes).toMatchObject([
      { kind: "playable", label: "episode.mkv" },
    ])
    expect(JSON.stringify(result)).not.toContain("fixture-session")
  })

  it("reports rejected Bhadoo sign-in credentials without retrying the listing", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ ok: false }, { status: 401 }))
      .mockResolvedValueOnce(
        new Response('<form id="login-form"></form>', {
          status: 401,
          headers: { "Content-Type": "text/html" },
        })
      )
      .mockResolvedValueOnce(Response.json({ ok: false }, { status: 401 }))
    const targetUrl = "https://index.example/fallback?id=folder"

    await expect(
      extractBhadooGoogleDriveIndex({
        request: {
          input: { kind: "source", sourceUrl: targetUrl },
          basicAuth: { username: "viewer", password: "fixture-password" },
        },
        targetUrl,
        plugin,
      })
    ).rejects.toMatchObject({ code: "INVALID_PASSWORD" })
    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })

  it("maps a redirect from the Bhadoo login page to INVALID_PASSWORD", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ ok: false }, { status: 401 }))
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { Location: "https://index.example/sign-in" },
        })
      )

    await expect(extractCredentialedFolder()).rejects.toMatchObject({
      code: "INVALID_PASSWORD",
    })
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it("maps a redirect from the Bhadoo login submission to INVALID_PASSWORD", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ ok: false }, { status: 401 }))
      .mockResolvedValueOnce(
        new Response('<form id="login-form"></form>', {
          status: 401,
          headers: { "Content-Type": "text/html" },
        })
      )
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { Location: "https://index.example/library" },
        })
      )

    await expect(extractCredentialedFolder()).rejects.toMatchObject({
      code: "INVALID_PASSWORD",
    })
    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })

  it("maps a non-JSON successful login page to INVALID_PASSWORD", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ ok: false }, { status: 401 }))
      .mockResolvedValueOnce(
        new Response('<form id="login-form"></form>', {
          status: 401,
          headers: { "Content-Type": "text/html" },
        })
      )
      .mockResolvedValueOnce(
        new Response("<html>Sign-in failed</html>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        })
      )

    await expect(extractCredentialedFolder()).rejects.toMatchObject({
      code: "INVALID_PASSWORD",
    })
  })

  it("recognizes a mixed-case HTML content type on the login page", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ ok: false }, { status: 401 }))
      .mockResolvedValueOnce(
        new Response('<form id="login-form"></form>', {
          status: 401,
          headers: { "Content-Type": "Text/HTML; charset=utf-8" },
        })
      )
      .mockResolvedValueOnce(
        Response.json(
          { ok: true },
          {
            headers: {
              "Set-Cookie": "session=fixture-session; Path=/; HttpOnly",
            },
          }
        )
      )
      .mockResolvedValueOnce(
        Response.json({
          nextPageToken: null,
          curPageIndex: 0,
          data: { files: [] },
        })
      )

    await expect(extractCredentialedFolder()).resolves.toBeDefined()
    expect(
      fetchSpy.mock.calls.filter(
        (call) =>
          calledUrl(call) === "https://index.example/login" &&
          call[1]?.method === "POST"
      )
    ).toHaveLength(1)
  })

  it("keeps only the latest non-deleted cookies by name", async () => {
    const headers = new Headers({ "Content-Type": "application/json" })
    headers.append("Set-Cookie", "session=stale-session; Path=/; HttpOnly")
    headers.append("Set-Cookie", "csrf=fixture-token; Path=/; HttpOnly")
    headers.append("Set-Cookie", "session=fixture-session; Path=/; HttpOnly")
    headers.append("Set-Cookie", "max_age=deleted; Max-Age= 0; Path=/")
    headers.append(
      "Set-Cookie",
      "expires=deleted; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/"
    )
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ ok: false }, { status: 401 }))
      .mockResolvedValueOnce(
        new Response('<form id="login-form"></form>', {
          status: 401,
          headers: { "Content-Type": "text/html" },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), { headers })
      )
      .mockResolvedValueOnce(
        Response.json({
          nextPageToken: null,
          curPageIndex: 0,
          data: { files: [] },
        })
      )

    await expect(extractCredentialedFolder()).resolves.toBeDefined()
    const [, , , retryRequest] = fetchSpy.mock.calls
    expect(new Headers(retryRequest?.[1]?.headers).get("Cookie")).toBe(
      "session=fixture-session; csrf=fixture-token"
    )
  })

  it("propagates a Bhadoo login response stream failure", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ ok: false }, { status: 401 }))
      .mockResolvedValueOnce(
        new Response('<form id="login-form"></form>', {
          status: 401,
          headers: { "Content-Type": "text/html" },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          new ReadableStream({
            start(controller) {
              controller.error(new Error("Bhadoo login stream failed"))
            },
          }),
          { headers: { "Content-Type": "application/json" } }
        )
      )

    await expect(extractCredentialedFolder()).rejects.toThrow(
      "Bhadoo login stream failed"
    )
    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })

  it("propagates an oversized Bhadoo login response", async () => {
    const responseBody = " ".repeat(UPSTREAM_RESPONSE_BYTE_LIMIT + 1)
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ ok: false }, { status: 401 }))
      .mockResolvedValueOnce(
        new Response('<form id="login-form"></form>', {
          status: 401,
          headers: { "Content-Type": "text/html" },
        })
      )
      .mockResolvedValueOnce(
        new Response(responseBody, {
          headers: {
            "Content-Type": "application/json",
            "Content-Length": String(responseBody.length),
          },
        })
      )

    await expect(extractCredentialedFolder()).rejects.toThrow(
      "Upstream response exceeded its byte limit."
    )
    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })

  it("reports Bhadoo sign-in rejected with an ok:false body without retrying the listing", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ ok: false }, { status: 401 }))
      .mockResolvedValueOnce(
        new Response('<form id="login-form"></form>', {
          status: 401,
          headers: { "Content-Type": "text/html" },
        })
      )
      .mockResolvedValueOnce(Response.json({ ok: false }))
    const targetUrl = "https://index.example/fallback?id=folder"

    await expect(
      extractBhadooGoogleDriveIndex({
        request: {
          input: { kind: "source", sourceUrl: targetUrl },
          basicAuth: { username: "viewer", password: "fixture-password" },
        },
        targetUrl,
        plugin,
      })
    ).rejects.toMatchObject({ code: "INVALID_PASSWORD" })
    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })

  it("reports a Bhadoo sign-in that returns no session cookie without retrying the listing", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ ok: false }, { status: 401 }))
      .mockResolvedValueOnce(
        new Response('<form id="login-form"></form>', {
          status: 401,
          headers: { "Content-Type": "text/html" },
        })
      )
      .mockResolvedValueOnce(Response.json({ ok: true }))
    const targetUrl = "https://index.example/fallback?id=folder"

    await expect(
      extractBhadooGoogleDriveIndex({
        request: {
          input: { kind: "source", sourceUrl: targetUrl },
          basicAuth: { username: "viewer", password: "fixture-password" },
        },
        targetUrl,
        plugin,
      })
    ).rejects.toThrow("did not return a session cookie")
    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })

  it("signs in again once when a Bhadoo form session expires", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ ok: false }, { status: 401 }))
      .mockResolvedValueOnce(
        new Response('<form id="login-form"></form>', {
          status: 401,
          headers: { "Content-Type": "text/html" },
        })
      )
      .mockResolvedValueOnce(
        Response.json(
          { ok: true },
          {
            headers: {
              "Set-Cookie": "session=expired-session; Path=/; HttpOnly",
            },
          }
        )
      )
      .mockResolvedValueOnce(
        Response.json({
          nextPageToken: "next-page",
          curPageIndex: 0,
          data: { files: [] },
        })
      )
      .mockResolvedValueOnce(Response.json({ ok: false }, { status: 401 }))
      .mockResolvedValueOnce(
        new Response('<form id="login-form"></form>', {
          status: 401,
          headers: { "Content-Type": "text/html" },
        })
      )
      .mockResolvedValueOnce(
        Response.json(
          { ok: true },
          {
            headers: {
              "Set-Cookie": "session=renewed-session; Path=/; HttpOnly",
            },
          }
        )
      )
      .mockResolvedValueOnce(
        Response.json({
          nextPageToken: null,
          curPageIndex: 0,
          data: {
            files: [
              {
                id: "file",
                name: "episode.mkv",
                mimeType: "video/x-matroska",
                link: "/download.aspx?file=fixture",
              },
            ],
          },
        })
      )
    const targetUrl = "https://index.example/fallback?id=folder"
    const result = await extractBhadooGoogleDriveIndex({
      request: {
        input: { kind: "source", sourceUrl: targetUrl },
        basicAuth: { username: "viewer", password: "fixture-password" },
      },
      targetUrl,
      plugin,
    })

    expect(fetchSpy.mock.calls.map(calledUrl)).toEqual([
      "https://index.example/0:fallback",
      "https://index.example/login",
      "https://index.example/login",
      "https://index.example/0:fallback",
      "https://index.example/0:fallback",
      "https://index.example/login",
      "https://index.example/login",
      "https://index.example/0:fallback",
    ])
    const loginPosts = fetchSpy.mock.calls.filter(
      (call) => calledUrl(call).endsWith("/login") && call[1]?.method === "POST"
    )
    expect(loginPosts).toHaveLength(2)
    const cookieOf = (index: number) =>
      new Headers(fetchSpy.mock.calls[index]?.[1]?.headers).get("Cookie")
    expect(cookieOf(3)).toBe("session=expired-session")
    expect(cookieOf(4)).toBe("session=expired-session")
    expect(cookieOf(7)).toBe("session=renewed-session")
    expect(result.nodes).toMatchObject([
      { kind: "playable", label: "episode.mkv" },
    ])
    expect(JSON.stringify(result)).not.toContain("expired-session")
    expect(JSON.stringify(result)).not.toContain("renewed-session")
  })

  it("sends a Bhadoo sign-in cookie under its own name", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ ok: false }, { status: 401 }))
      .mockResolvedValueOnce(
        new Response('<form id="login-form"></form>', {
          status: 401,
          headers: { "Content-Type": "text/html" },
        })
      )
      .mockResolvedValueOnce(
        Response.json(
          { ok: true },
          {
            headers: {
              "Set-Cookie": "bhadoo_sid=fixture-sid; Path=/; HttpOnly",
            },
          }
        )
      )
      .mockResolvedValueOnce(
        Response.json({
          nextPageToken: null,
          curPageIndex: 0,
          data: {
            files: [
              {
                id: "file",
                name: "episode.mkv",
                mimeType: "video/x-matroska",
                link: "/download.aspx?file=fixture",
              },
            ],
          },
        })
      )
    const targetUrl = "https://index.example/fallback?id=folder"
    const result = await extractBhadooGoogleDriveIndex({
      request: {
        input: { kind: "source", sourceUrl: targetUrl },
        basicAuth: { username: "viewer", password: "fixture-password" },
      },
      targetUrl,
      plugin,
    })

    for (const [, init] of fetchSpy.mock.calls.slice(3)) {
      expect(new Headers(init?.headers).get("Cookie")).toBe(
        "bhadoo_sid=fixture-sid"
      )
    }
    expect(result.nodes).toMatchObject([
      { kind: "playable", label: "episode.mkv" },
    ])
    expect(JSON.stringify(result)).not.toContain("fixture-sid")
  })

  it("supports the Bhadoo reverse-envelope response protocol", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response("JSON endpoint unavailable", { status: 404 })
      )
      .mockResolvedValueOnce(
        new Response(
          createBhadooReverseEnvelope({
            nextPageToken: null,
            curPageIndex: 0,
            data: {
              files: [
                {
                  id: "wrapped-file",
                  name: "wrapped-video.mkv",
                  mimeType: "video/x-matroska",
                  link: "/download.aspx?file=wrapped",
                },
              ],
            },
          })
        )
      )

    const result = await extractBhadooGoogleDriveIndex({
      request: {
        input: { kind: "source", sourceUrl: "https://drive.example/0:/" },
        basicAuth: { username: "viewer", password: "secret" },
      },
      targetUrl: "https://drive.example/0:/",
      plugin,
      publicAssetOrigin: "https://lynvo.example",
    })

    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(fetchSpy.mock.calls[0]?.[1]).toMatchObject({
      headers: { Authorization: `Basic ${btoa("viewer:secret")}` },
    })
    expect(fetchSpy.mock.calls[1]?.[1]).toMatchObject({
      headers: {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        Authorization: `Basic ${btoa("viewer:secret")}`,
      },
      body: "password=&page_token=&page_index=0",
    })
    expect(result.nodes).toMatchObject([
      { kind: "playable", label: "wrapped-video.mkv" },
    ])
  })

  it("treats a trailing-slash video filename as an index folder", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      Response.json({
        nextPageToken: null,
        curPageIndex: 0,
        data: {
          files: [
            {
              id: "nested-folder",
              name: "Real files",
              mimeType: "application/vnd.google-apps.folder",
            },
          ],
        },
      })
    )

    const result = await extractBhadooGoogleDriveIndex({
      request: {
        input: {
          kind: "source",
          sourceUrl: "https://drive.example/0:/fake-video.mkv/",
        },
      },
      targetUrl: "https://drive.example/0:/fake-video.mkv/",
      plugin,
      publicAssetOrigin: "https://lynvo.example",
    })

    expect(result.nodes).toMatchObject([
      {
        kind: "resolvable",
        label: "Real files",
        resolutionKind: "folder",
      },
    ])
  })

  it("rejects a repeated Bhadoo continuation token", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      Response.json({
        nextPageToken: "repeated-token",
        curPageIndex: 0,
        data: { files: [] },
      })
    )

    await expect(
      extractBhadooGoogleDriveIndex({
        request: {
          input: { kind: "source", sourceUrl: "https://drive.example/0:/" },
        },
        targetUrl: "https://drive.example/0:/",
        plugin,
        publicAssetOrigin: "https://lynvo.example",
      })
    ).rejects.toThrow("repeated a continuation token")
  })
})

describe("OneDrive source adapter", () => {
  const [, , plugin] = LYNVO_PLUGIN_CATALOG

  it("maps folders and video files while skipping unrelated files", () => {
    const nodes = createOneDriveNodes({
      items: [
        { id: "folder-1", name: "Folder % 1", folder: {} },
        {
          id: "file-1",
          name: "playable-item.mp4",
          file: {},
          size: 203059200,
        },
        { id: "image-1", name: "cover.jpg", file: {} },
      ],
      currentPath: "/Collections",
      origin: "https://index.example",
      hashedPassword: "token",
    })
    expect(nodes).toMatchObject([
      {
        kind: "resolvable",
        label: "Folder % 1",
        nodeUrl: "https://index.example/Collections/Folder%20%25%201",
        resolutionKind: "folder",
      },
      {
        kind: "playable",
        label: "playable-item.mp4",
        size: "193.65 MB",
        rangeRequest: "unknown",
      },
    ])
  })

  it("maps malformed percent-encoded paths to unsupported URLs", async () => {
    await expect(
      extractOneDriveIndex({
        request: {
          input: {
            kind: "source",
            sourceUrl: "https://index.example/Collections%",
          },
        },
        targetUrl: "https://index.example/Collections%",
        plugin,
      })
    ).rejects.toMatchObject({ code: "UNSUPPORTED_URL" })
  })

  it("extracts Next.js page data and forwards a hashed Plugin Domain password", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        '<script id="__NEXT_DATA__" type="application/json">' +
          JSON.stringify({
            props: {
              pageProps: {
                folder: {
                  value: [
                    { id: "file-1", name: "playable-item.mp4", file: {} },
                  ],
                },
              },
            },
          }) +
          "</script>"
      )
    )
    const result = await extractOneDriveIndex({
      request: {
        input: {
          kind: "source",
          sourceUrl: "https://index.example/Collections",
        },
        password: "domain-password",
      },
      targetUrl: "https://index.example/Collections",
      plugin,
      publicAssetOrigin: "https://lynvo.example",
    })
    expect(result.nodes).toMatchObject([{ kind: "playable" }])
    expect(fetchSpy.mock.calls[0][1]?.headers).toHaveProperty(
      "od-protected-token"
    )
  })

  it("continues the pagination token embedded in the initial page", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          '<script id="__NEXT_DATA__" type="application/json">' +
            JSON.stringify({
              props: {
                pageProps: {
                  folder: { value: [] },
                  next: "initial-continuation",
                },
              },
            }) +
            "</script>"
        )
      )
      .mockResolvedValueOnce(
        Response.json({
          folder: {
            value: [{ id: "continued", name: "continued.mp4", file: {} }],
          },
        })
      )

    const result = await extractOneDriveIndex({
      request: {
        input: {
          kind: "source",
          sourceUrl: "https://index.example/Collections",
        },
      },
      targetUrl: "https://index.example/Collections",
      plugin,
      publicAssetOrigin: "https://lynvo.example",
    })

    expect(result.nodes).toMatchObject([{ label: "continued.mp4" }])
    expect(calledUrl(fetchSpy.mock.calls[1])).toContain(
      "next=initial-continuation"
    )
  })

  it.each([
    ["password-required", undefined, "PASSWORD_REQUIRED"],
    ["invalid-password", "wrong-password", "INVALID_PASSWORD"],
  ] as const)(
    "keeps the %s envelope when the initial page returns 401",
    async (_envelope, password, expected) => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(null, { status: 401 })
      )

      let error: unknown
      try {
        await extractOneDriveIndex({
          request: {
            input: {
              kind: "source",
              sourceUrl: "https://index.example/Collections",
            },
            password,
          },
          targetUrl: "https://index.example/Collections",
          plugin,
          publicAssetOrigin: "https://lynvo.example",
        })
      } catch (cause) {
        error = cause
      }

      expect(error).toBeInstanceOf(ProtocolError)
      expect(error).toMatchObject({ code: expected })
      // SAFETY: the instance and code assertions above prove error is a ProtocolError.
      const response = toProtocolErrorResponse(error as ProtocolError)
      expect(response.status).toBe(401)
      expect(await response.json()).toMatchObject({
        ok: false,
        error: { code: expected },
      })
    }
  )

  it("rejects oversized upstream response bodies", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response("oversized", {
          headers: { "Content-Length": String(2 * 1024 * 1024 + 1) },
        })
    )

    await expect(
      extractOneDriveIndex({
        request: {
          input: {
            kind: "source",
            sourceUrl: "https://index.example/Collections",
          },
        },
        targetUrl: "https://index.example/Collections",
        plugin,
        publicAssetOrigin: "https://lynvo.example",
      })
    ).rejects.toThrow("response exceeded its byte limit")
  })

  it("validates every redirect before following it", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(null, {
          status: 302,
          headers: { Location: "http://127.0.0.1/private" },
        })
    )

    await expect(
      extractOneDriveIndex({
        request: {
          input: {
            kind: "source",
            sourceUrl: "https://index.example/Collections",
          },
        },
        targetUrl: "https://index.example/Collections",
        plugin,
        publicAssetOrigin: "https://lynvo.example",
      })
    ).rejects.toThrow()
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(fetchSpy.mock.calls[0][1]?.redirect).toBe("manual")
  })
})

describe("Google Drive public files source adapter", () => {
  const [, plugin] = LYNVO_PLUGIN_CATALOG
  const folderItem = [
    "folder-id",
    ["parent-id"],
    "Nested folder",
    "application/vnd.google-apps.folder",
  ]
  const videoItem = [
    "video-id",
    ["parent-id"],
    "Café video.mkv",
    "video/x-matroska",
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    1105713,
  ]
  const unrelatedItem = [
    "document-id",
    ["parent-id"],
    "Notes.txt",
    "text/plain",
  ]

  const createFolderHtml = (): string => {
    const payload = Array.from(
      new TextEncoder().encode(
        JSON.stringify([[folderItem, videoItem, unrelatedItem]])
      )
    )
      .map((byte) => `\\x${byte.toString(16).padStart(2, "0")}`)
      .join("")
    return `<title>Public tests – Google Drive</title><script>window['_DRIVE_ivd'] = '${payload}';</script>`
  }

  it("extracts a file ID and creates the direct download URL", () => {
    const fileId = extractGoogleDriveFileId(
      "https://drive.google.com/file/d/1AbCdEfGh123/view?usp=sharing"
    )

    expect(fileId).toBe("1AbCdEfGh123")
    expect(createGoogleDriveDownloadUrl(fileId)).toBe(
      "https://drive.usercontent.google.com/download?id=1AbCdEfGh123&export=download&confirm=t"
    )
  })

  it("rejects folder links and lookalike domains", () => {
    expect(() =>
      extractGoogleDriveFileId(
        "https://drive.google.com/drive/folders/1AbCdEfGh123"
      )
    ).toThrow(ProtocolError)
    expect(() =>
      extractGoogleDriveFileId(
        "https://drive.google.com.example/file/d/1AbCdEfGh123/view"
      )
    ).toThrow(ProtocolError)
  })

  it("maps malformed percent-encoded IDs to unsupported URLs", () => {
    expect(() =>
      extractGoogleDriveFileId("https://drive.google.com/file/d/%")
    ).toThrowError(expect.objectContaining({ code: "UNSUPPORTED_URL" }))
    expect(() =>
      extractGoogleDriveFolderId("https://drive.google.com/drive/folders/%")
    ).toThrowError(expect.objectContaining({ code: "UNSUPPORTED_URL" }))
  })

  it("encodes public folder IDs in resolvable node URLs", () => {
    expect(
      createGoogleDrivePublicFolderNodes([
        {
          id: "folder/id?name#fragment",
          name: "Nested folder",
          mimeType: "application/vnd.google-apps.folder",
        },
      ])
    ).toEqual([
      {
        kind: "resolvable",
        id: "folder/id?name#fragment",
        label: "Nested folder",
        nodeUrl:
          "https://drive.google.com/drive/folders/folder%2Fid%3Fname%23fragment",
        resolutionKind: "folder",
      },
    ])
  })

  it("parses public folders into unresolved items and playable root files", () => {
    expect(
      extractGoogleDriveFolderId(
        "https://drive.google.com/drive/folders/folder-id?usp=sharing"
      )
    ).toBe("folder-id")

    const items = parseGoogleDrivePublicFolderItems(createFolderHtml())
    expect(createGoogleDrivePublicFolderNodes(items)).toEqual([
      {
        kind: "resolvable",
        id: "folder-id",
        label: "Nested folder",
        nodeUrl: "https://drive.google.com/drive/folders/folder-id",
        resolutionKind: "folder",
      },
      {
        kind: "playable",
        id: "video-id",
        label: "Café video.mkv",
        url: "https://drive.usercontent.google.com/download?id=video-id&export=download&confirm=t",
        size: "1.05 MB",
        status: "unknown",
      },
    ])
  })

  it("decodes both cases of hex-escaped public folder payloads", () => {
    const uppercasePayload = createFolderHtml().replaceAll("\\x", "\\X")

    expect(parseGoogleDrivePublicFolderItems(uppercasePayload)).toEqual(
      parseGoogleDrivePublicFolderItems(createFolderHtml())
    )
  })

  it("extracts a public folder page without Google authentication", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(createFolderHtml(), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      })
    )

    const result = await extractGoogleDrivePublicFolder({
      request: {
        input: {
          kind: "source",
          sourceUrl: "https://drive.google.com/drive/folders/parent-id",
        },
      },
      targetUrl: "https://drive.google.com/drive/folders/parent-id",
      plugin,
      publicAssetOrigin: "https://lynvo.example",
    })

    expect(result.plugin.pageTitle).toBe("Public tests")
    expect(result.nodes).toHaveLength(2)
  })

  it("rejects folder pages without the public listing payload", () => {
    expect(() =>
      parseGoogleDrivePublicFolderItems("<html>Sign in</html>")
    ).toThrow("Google Drive folder is not publicly accessible.")
  })

  it("returns one playable direct-download node", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(new Uint8Array([0]), {
        status: 206,
        headers: {
          "Content-Disposition": 'attachment; filename="example-video.mkv"',
          "Content-Range": "bytes 0-0/1105713",
        },
      })
    )
    const result = await extractGoogleDrivePublicFile({
      request: {
        input: {
          kind: "source",
          sourceUrl:
            "https://drive.google.com/file/d/1AbCdEfGh123/view?usp=sharing",
        },
      },
      targetUrl:
        "https://drive.google.com/file/d/1AbCdEfGh123/view?usp=sharing",
      plugin,
      publicAssetOrigin: "https://lynvo.example",
    })

    expect(result.nodes).toEqual([
      {
        kind: "playable",
        id: "1AbCdEfGh123",
        label: "example-video.mkv",
        url: "https://drive.usercontent.google.com/download?id=1AbCdEfGh123&export=download&confirm=t",
        size: "1.05 MB",
        status: "unknown",
        rangeRequest: "supported",
      },
    ])
  })

  it("reports unsupported range requests for Google Drive files", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(new Uint8Array([0]), {
        status: 200,
        headers: {
          "Content-Disposition": 'attachment; filename="example-video.mkv"',
          "Content-Length": "1105713",
        },
      })
    )

    const result = await extractGoogleDrivePublicFile({
      request: {
        input: {
          kind: "source",
          sourceUrl: "https://drive.google.com/file/d/1AbCdEfGh123/view",
        },
      },
      targetUrl: "https://drive.google.com/file/d/1AbCdEfGh123/view",
      plugin,
      publicAssetOrigin: "https://lynvo.example",
    })

    expect(result.nodes[0]).toMatchObject({
      kind: "playable",
      rangeRequest: "unsupported",
    })
  })

  it("uses the plain filename when an extended UTF-8 filename is malformed", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, {
        status: 206,
        headers: {
          "Content-Disposition":
            "attachment; filename=fallback.mkv; filename*=UTF-8''bad%",
          "Content-Range": "bytes 0-0/1",
        },
      })
    )

    await expect(
      fetchGoogleDrivePublicFileMetadata(
        "https://drive.usercontent.google.com/download?id=file-id"
      )
    ).resolves.toMatchObject({ filename: "fallback.mkv" })
  })

  it("preserves a Drive resource key in the download URL", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(new Uint8Array([0]), {
        status: 206,
        headers: {
          "Content-Disposition":
            'attachment; filename="resource-key-video.m2ts"',
          "Content-Range": "bytes 0-0/203059200",
        },
      })
    )

    const result = await extractGoogleDrivePublicFile({
      request: {
        input: {
          kind: "source",
          sourceUrl:
            "https://drive.google.com/file/d/resource-key-file-id/view?resourcekey=0-example-key",
        },
      },
      targetUrl:
        "https://drive.google.com/file/d/resource-key-file-id/view?resourcekey=0-example-key",
      plugin,
      publicAssetOrigin: "https://lynvo.example",
    })

    const expectedUrl =
      "https://drive.usercontent.google.com/download?id=resource-key-file-id&export=download&confirm=t&resourcekey=0-example-key"
    expect(calledUrl(fetchSpy.mock.calls[0])).toBe(expectedUrl)
    expect(result.nodes[0]).toMatchObject({
      url: expectedUrl,
      size: "193.65 MB",
      rangeRequest: "supported",
    })
  })

  it("classifies an HTML download response as Google Drive rate limiting", async () => {
    const response = new Response("<html>quota exceeded</html>", {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    })
    if (!response.body) {
      throw new Error("Expected the test response to have a body.")
    }
    const cancel = vi.spyOn(response.body, "cancel")
    vi.spyOn(globalThis, "fetch").mockResolvedValue(response)

    await expect(
      fetchGoogleDrivePublicFileMetadata(
        "https://drive.usercontent.google.com/download?id=file-id"
      )
    ).rejects.toThrow(
      "Google Drive file is rate-limited. Try again in 24 hours."
    )
    expect(cancel).toHaveBeenCalledOnce()
  })

  it("does not mistake a partial response length for the Drive file size", async () => {
    const response = new Response(new Uint8Array([0]), {
      status: 206,
      headers: {
        "Content-Disposition": 'attachment; filename="example-video.mkv"',
        "Content-Length": "1",
        "Content-Range": "bytes 0-0/*",
      },
    })
    const cancel = vi.spyOn(response.body!, "cancel")
    vi.spyOn(globalThis, "fetch").mockResolvedValue(response)

    await expect(
      fetchGoogleDrivePublicFileMetadata(
        "https://drive.usercontent.google.com/download?id=file-id"
      )
    ).resolves.toEqual({
      filename: "example-video.mkv",
      rangeRequest: "supported",
    })
    expect(cancel).toHaveBeenCalledOnce()
  })
})
