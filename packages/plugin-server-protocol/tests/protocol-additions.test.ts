import { describe, expect, it } from "vitest"

import {
  ProtocolError,
  PROTOCOL_ERROR_STATUS,
  createGroupNode,
  createPlayableNode,
  createResolvableNode,
  extractSuccessSchema,
  isCompatibleProtocolVersion,
  isProtocolError,
  mediaNodeSchema,
  toProtocolErrorResponse,
  usageResponseSchema,
  validExtractPendingFixture,
  validPluginServerManifestFixture,
  validUsageResponseFixture,
  createPluginServerRuntime,
  describeExtractTarget,
} from "../src/index"

const createRuntime = (
  options: {
    discover?: (options: { targetUrl: string }) => never
  } = {}
) =>
  createPluginServerRuntime({
    manifest: validPluginServerManifestFixture,
    auth: { validate: () => true },
    usage: () => validUsageResponseFixture,
    extract: () => ({
      plugin: {
        pluginServerId: "example-media",
        displayName: "Example Media",
      },
      nodes: [],
      extensions: {},
    }),
    ...options,
  })

describe("protocol errors", () => {
  it("serializes typed errors with retry guidance", async () => {
    const error = new ProtocolError("RATE_LIMITED", "Capacity exhausted.", {
      retryAfterSeconds: 900,
    })
    expect(isProtocolError(error)).toBe(true)
    const response = toProtocolErrorResponse(error)
    expect(response.status).toBe(429)
    expect(response.headers.get("retry-after")).toBe("900")
    // SAFETY: the response body is serialized by toProtocolErrorResponse,
    // whose envelope is exactly this error shape.
    const body = (await response.json()) as {
      error: { code: string; retryAfterSeconds?: number }
    }
    expect(body.error.code).toBe("RATE_LIMITED")
    expect(body.error.retryAfterSeconds).toBe(900)
  })

  it("serializes typed errors without retry guidance", async () => {
    const response = toProtocolErrorResponse(
      new ProtocolError("NODE_EXPIRED", "The link expired.")
    )
    expect(response.status).toBe(410)
    expect(response.headers.get("retry-after")).toBeNull()
  })

  it("does not classify ordinary errors", () => {
    expect(isProtocolError(new Error("RATE_LIMITED"))).toBe(false)
  })
})

describe("node factories", () => {
  it("produces schema-conforming playable nodes", () => {
    const node = createPlayableNode({
      url: "https://media.example/file.mp4",
      label: "File",
      expiry: Date.now() + 60_000,
      expirySource: "signed-url",
    })
    expect(mediaNodeSchema.decode(node).ok).toBe(true)
  })

  it("produces schema-conforming resolvable nodes", () => {
    const node = createResolvableNode({
      label: "Folder",
      nodeUrl: "https://media.example/folder",
      resolutionKind: "folder",
    })
    expect(mediaNodeSchema.decode(node).ok).toBe(true)
  })

  it("produces schema-conforming group nodes with nested children", () => {
    const node = createGroupNode({
      label: "Season",
      children: [
        createPlayableNode({
          url: "https://media.example/1.mp4",
          label: "Episode 1",
        }),
      ],
    })
    expect(mediaNodeSchema.decode(node).ok).toBe(true)
  })
})

describe("usage resetsAt validation", () => {
  it("accepts ISO timestamps and rejects other strings", () => {
    const metric = {
      id: "metric",
      label: "Metric",
      used: 1,
      limit: 30,
      unit: "extractions",
      period: "daily",
      resetsAt: new Date(Date.UTC(2026, 7, 28)).toISOString(),
    }
    expect(usageResponseSchema.decode({ metrics: [metric] }).ok).toBe(true)
    expect(
      usageResponseSchema.decode({
        metrics: [{ ...metric, resetsAt: "tomorrow" }],
      }).ok
    ).toBe(false)
  })
})

describe("deferred extraction", () => {
  it("accepts a pending response with retry guidance", () => {
    expect(extractSuccessSchema.decode(validExtractPendingFixture).ok).toBe(
      true
    )
    expect(validExtractPendingFixture.pending?.retryAfterSeconds).toBe(30)
  })

  it("rejects pending responses without a positive retry interval", () => {
    expect(
      extractSuccessSchema.decode({
        ...validExtractPendingFixture,
        pending: { retryAfterSeconds: 0 },
      }).ok
    ).toBe(false)
  })
})

describe("runtime lifecycle hooks", () => {
  it("observes accepted requests and decoded results without re-parsing", async () => {
    const accepted: Array<string> = []
    const results: Array<string> = []
    const runtime = createPluginServerRuntime({
      manifest: validPluginServerManifestFixture,
      auth: { validate: () => true },
      usage: () => ({ metrics: validUsageResponseFixture.metrics }),
      extract: () => ({
        plugin: {
          pluginServerId: "example-media",
          displayName: "Example Media",
        },
        nodes: [],
        extensions: {},
      }),
      onExtractAccepted: (context) => {
        accepted.push(describeExtractTarget(context.target))
      },
      onExtractResult: (context) => {
        results.push(
          "error" in context.result ? context.result.error.code : "success"
        )
      },
    })
    const request = new Request("https://server.example/extract", {
      method: "POST",
      body: JSON.stringify({
        input: { kind: "source", sourceUrl: "https://media.example.com/video" },
      }),
    })
    const response = await runtime.handleExtract(request, {})
    expect(response.status).toBe(200)
    expect(accepted).toEqual(["https://media.example.com/video"])
    expect(results).toEqual(["success"])
  })
})

describe("HTTP status mapping", () => {
  it("uses the documented status for unsupported discovery", async () => {
    const response = await createRuntime().handleDiscover(
      new Request("https://server.example/discover"),
      {}
    )

    expect(response.status).toBe(PROTOCOL_ERROR_STATUS.UNSUPPORTED_URL)
    expect(await response.json()).toMatchObject({
      error: { code: "UNSUPPORTED_URL" },
    })
  })

  it("uses the documented status for temporary discovery failures", async () => {
    const response = await createRuntime({
      discover: () => {
        throw new Error("upstream unavailable")
      },
    }).handleDiscover(
      new Request("https://server.example/discover", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: "https://example.com/source" }),
      }),
      {}
    )

    expect(response.status).toBe(PROTOCOL_ERROR_STATUS.TEMPORARY_FAILURE)
    expect(await response.json()).toMatchObject({
      error: { code: "TEMPORARY_FAILURE" },
    })
  })
})

describe("usage deltas and node extensions", () => {
  it("accepts usage deltas and node extensions on extract success", () => {
    const response = {
      plugin: {
        pluginServerId: "dev.lynvo.example-plugin-server",
        displayName: "Example Plugin Server",
      },
      nodes: [
        {
          kind: "playable",
          label: "Video",
          url: "https://media.example.com/v.mp4",
          extensions: { vendor: { subtitle: "en" } },
        },
      ],
      extensions: {},
      usageDelta: [{ id: "proxy-credits", used: 2, unit: "credits" }],
    }
    expect(extractSuccessSchema.decode(response).ok).toBe(true)
  })

  it("rejects negative usage deltas", () => {
    const response = {
      plugin: {
        pluginServerId: "dev.lynvo.example-plugin-server",
        displayName: "Example Plugin Server",
      },
      nodes: [],
      extensions: {},
      usageDelta: [{ id: "proxy-credits", used: -1 }],
    }
    expect(extractSuccessSchema.decode(response).ok).toBe(false)
  })
})

describe("protocol version compatibility", () => {
  it("accepts any minor within the current major", () => {
    expect(isCompatibleProtocolVersion("1.0")).toBe(true)
    expect(isCompatibleProtocolVersion("1.4")).toBe(true)
    expect(isCompatibleProtocolVersion("2.0")).toBe(false)
    expect(isCompatibleProtocolVersion("1")).toBe(false)
    expect(isCompatibleProtocolVersion("1.x")).toBe(false)
  })
})

describe("private runtime responses", () => {
  const request = (padding = 0) =>
    new Request("https://server.example/extract", {
      method: "POST",
      body:
        JSON.stringify({
          input: {
            kind: "source",
            sourceUrl: "https://media.example.com/video",
          },
        }) + " ".repeat(padding),
    })
  it("rejects oversized valid JSON before extraction", async () => {
    const response = await createRuntime().handleExtract(request(65_536), {})
    expect(response.status).toBe(413)
    expect(response.headers.get("cache-control")).toBe("no-store")
  })
  it("reports a typed failure once with its retry guidance", async () => {
    const outcomes: Array<object> = []
    const runtime = createPluginServerRuntime({
      manifest: validPluginServerManifestFixture,
      auth: { validate: () => true },
      usage: () => validUsageResponseFixture,
      extract: () => {
        throw new ProtocolError("RATE_LIMITED", "Busy", {
          retryAfterSeconds: 5,
        })
      },
      onExtractResult: ({ result }) => {
        outcomes.push(result)
      },
    })
    const response = await runtime.handleExtract(request(), {})
    expect(response.status).toBe(429)
    expect(outcomes).toEqual([await response.json()])
    for (const result of [
      response,
      await runtime.handleVerify(request(), {}),
      await runtime.handleUsage(request(), {}),
    ]) {
      expect(result.headers.get("cache-control")).toBe("no-store")
    }
  })
})
