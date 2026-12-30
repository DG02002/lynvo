import {
  ProtocolError,
  toProtocolErrorResponse,
} from "@dg02002/lynvo-plugin-server-protocol"
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test"
import { afterEach, expect, it, onTestFinished, vi } from "vitest"
import type { SavedLinkApiRecord } from "~shared/api-contracts"

import { connect, createUser, openRoom, saveBody } from "./support/account"
import {
  extracted,
  mirror,
  playable,
  pluginServer,
  SERVER_ORIGIN,
} from "./support/plugin-server"

afterEach(() => {
  vi.unstubAllGlobals()
})

const MEDIAN_RUNS = 9
const UPSTREAM_DELAY_MS = 20
const OVERHEAD_LIMIT_MS = 100

const openAccount = async () => {
  const userId = await createUser()
  const room = openRoom(userId)
  const tab = await connect(userId)
  const read = async (url: string): Promise<SavedLinkApiRecord> => {
    const response = await room.send("/api/data/links")
    const { links } = await response.json<{
      links: Array<SavedLinkApiRecord>
    }>()
    const link = links.find((candidate) => candidate.url === url)
    if (!link) {
      throw new Error("The link was not saved")
    }
    return link
  }
  const save = async (url: string): Promise<string> => {
    const response = await room.send("/api/data/links/create-or-update", {
      ...saveBody(url),
      extractionState: "queued",
    })
    const { id } = await response.json<{ id: string }>()
    return id
  }
  const reaches = (id: string, state: "complete" | "failed" | "pending") =>
    tab.find(
      (message) =>
        message.type === "extraction.progress" &&
        message.linkId === id &&
        message.state === state
    )
  const usage = async () => {
    const response = await room.send("/api/data/usage")
    const { metrics } = await response.json<{
      metrics: Array<{ used: number; limit: number }>
    }>()
    return metrics
  }
  return { ...room, userId, tab, read, save, reaches, usage }
}

const openCustomAccount = async (
  ...[extract]: Parameters<typeof pluginServer>
) => {
  const upstream = pluginServer(extract)
  vi.stubGlobal("fetch", upstream.fetchUpstream)
  const account = await openAccount()
  const response = await account.send("/api/plugin-servers", {
    baseUrl: SERVER_ORIGIN,
    apiKey: "server-key",
  })
  expect(await response.json()).toMatchObject({ success: true })
  return { ...account, calls: upstream.calls }
}

it("adds a local server without a key and opens links through it", async () => {
  const origin = "http://localhost:8798"
  const upstream = pluginServer(() => extracted([playable("one.mkv")]), origin)
  vi.stubGlobal("fetch", upstream.fetchUpstream)
  const account = await openAccount()
  const refused = await account.send("/api/plugin-servers", {
    baseUrl: SERVER_ORIGIN,
    apiKey: "",
  })
  expect(refused.status).toBe(422)
  const added = await account.send("/api/plugin-servers", {
    baseUrl: "localhost:8798",
    apiKey: "",
  })
  expect(await added.json()).toMatchObject({ success: true })
  const id = await account.save("https://films.example/one")
  await account.reaches(id, "complete")
  expect(upstream.calls).toMatchObject([{ authorization: null }])
})

it("saves through the managed server and fills in links and artwork", async () => {
  const account = await openAccount()
  const url = "https://media.example/Heat.1995.1080p.mkv"
  const id = await account.save(url)
  await account.reaches(id, "complete")
  const artwork = await account.tab.until(() =>
    account.tab.received.find(
      (message) =>
        message.type === "sync.delta" &&
        message.op.kind === "links" &&
        message.op.upsert.some((link) => link.artwork !== undefined)
    )
  )
  expect(artwork).toMatchObject({
    op: { upsert: [{ id, artwork: { posterPath: "/heat.jpg" } }] },
  })
  const link = await account.read(url)
  expect(link.extractionState).toBe("complete")
  expect(JSON.parse(link.metaJson)).toMatchObject({
    extraction: { extractedLinks: [{ url: "https://cdn.example/heat.mkv" }] },
  })
  expect((await account.usage()).map(({ used }) => used)).toEqual([1, 1])
})

it("keeps the episode images of a saved show with its link", async () => {
  const account = await openAccount()
  const url = "https://media.example/night-harbor"
  const readEpisodes = async () => (await account.read(url)).artwork?.episodes
  const episode = (season: number, number: number) => ({
    label: `Night.Harbor.S0${season}E0${number}.1080p.mkv`,
    url: `https://cdn.example/${season}-${number}.mkv`,
    type: "file",
    mediaNodeKind: "playable",
  })
  const response = await account.send("/api/data/links/create-or-update", {
    ...saveBody(url),
    title: "Night Harbor",
    meta: JSON.stringify({
      schemaVersion: 3,
      source: {},
      extraction: {
        extractedLinks: [
          {
            label: "Season 1",
            id: "season-1",
            type: "folder",
            mediaNodeKind: "group",
            children: [episode(1, 1), episode(1, 2)],
          },
          {
            label: "Season 2",
            id: "season-2",
            type: "folder",
            mediaNodeKind: "group",
            children: [episode(2, 1)],
          },
        ],
      },
      playback: { openedUrls: [] },
    }),
  })
  const { id } = await response.json<{ id: string }>()
  const saved = {
    "1:1": { title: "Tide 1", stillPath: "/still-1.jpg" },
    "1:2": { title: "Tide 2", stillPath: "/still-2.jpg" },
    "2:1": { title: "Tide 1", stillPath: "/still-1.jpg" },
  }
  await vi.waitFor(async () => expect(await readEpisodes()).toEqual(saved))

  await runInDurableObject(account.stub, (_, { storage }) => {
    storage.sql.exec("UPDATE links SET artwork_json = NULL")
  })
  await account.send(`/api/data/links/files?ids=${id}`)
  await vi.waitFor(async () => expect(await readEpisodes()).toEqual(saved))
})

it("opens direct links without using the allowance, even when it is spent", async () => {
  const account = await openAccount()
  await account.send("/api/data/usage")
  await runInDurableObject(account.stub, (_instance, state) => {
    const today = new Date().toISOString().slice(0, 10)
    state.storage.sql.exec(
      "INSERT INTO user_quota VALUES ('lynvo-plugin-server-operations', ?, 30)",
      today
    )
  })
  const id = await account.save("https://files.example/Heat.1995.1080p.mkv")
  await account.reaches(id, "complete")
  expect((await account.usage()).map(({ used }) => used)).toEqual([30, 0])
})

it("gives up on a managed source that never answers after 20 seconds", async () => {
  const account = await openAccount()
  const url = "https://media.example/silent"
  const { setTimeout: startTimer } = globalThis
  vi.stubGlobal("setTimeout", (run: () => void, delayMs: number) =>
    startTimer(run, delayMs === 20_000 ? 1 : delayMs)
  )
  const id = await account.save(url)
  await account.reaches(id, "failed")
  expect(await account.read(url)).toMatchObject({
    extractionError: "This source took too long to answer. Try again.",
  })
  expect((await account.usage()).map(({ used }) => used)).toEqual([0, 0])
})

it("marks a folder that was read in part until it is read again", async () => {
  const account = await openAccount()
  const url = "https://media.example/large/"
  const id = await account.save(url)
  await account.reaches(id, "complete")
  const saved = await account.read(url)
  expect(saved.card?.fileCount).toBe(2)
  expect(JSON.parse(saved.metaJson)).toMatchObject({
    extraction: { isIncomplete: true },
  })
  const opened = await account.send("/api/extract", { url })
  const { links, isIncomplete } = await opened.json<{
    links: Array<object>
    isIncomplete?: boolean
  }>()
  expect(isIncomplete).toBe(true)
  await account.send("/api/data/links/apply-metadata-operation", {
    operationId: crypto.randomUUID(),
    id,
    operation: { kind: "replaceExtraction", extractedLinks: links },
  })
  expect(
    JSON.parse((await account.read(url)).metaJson).extraction
  ).not.toHaveProperty("isIncomplete")
})

it("keeps the first pages when the managed server is stopped midway", async () => {
  const account = await openAccount()
  const url = "https://media.example/stopped/"
  await account.reaches(await account.save(url), "complete")
  const saved = await account.read(url)
  expect(saved.card?.fileCount).toBe(1)
  expect(JSON.parse(saved.metaJson)).toMatchObject({
    source: { sourceName: "OneDrive Index" },
    extraction: { isIncomplete: true },
  })
})

it("refunds a failed managed extraction and explains the failure", async () => {
  const account = await openAccount()
  const url = "https://media.example/fail/UNSUPPORTED_URL"
  await account.reaches(await account.save(url), "failed")
  expect(await account.read(url)).toMatchObject({
    extractionState: "failed",
    extractionError: "The URL does not point at playable media.",
  })
  expect((await account.usage()).map(({ used }) => used)).toEqual([0, 0])
})

it("resumes a deferred extraction at the exact time with the same step", async () => {
  const account = await openAccount()
  const url = "https://media.example/pending"
  const id = await account.save(url)
  await account.reaches(id, "pending")
  await runInDurableObject(account.stub, (_instance, state) => {
    expect(
      state.storage.sql
        .exec("SELECT extraction_state, resume_node_id FROM links")
        .one()
    ).toEqual({ extraction_state: "queued", resume_node_id: "step-2" })
    state.storage.sql.exec("UPDATE links SET extraction_available_at = 0")
  })
  await runDurableObjectAlarm(account.stub)
  await account.reaches(id, "complete")
  expect(await account.read(url)).toMatchObject({
    extractionState: "complete",
  })
})

it("shows the first page of a folder before the rest has loaded", async () => {
  const account = await openAccount()
  const id = await account.save("https://media.example/folder/")
  await account.reaches(id, "complete")
  const views = account.tab.received.flatMap((message) => {
    if (message.type !== "sync.delta" || message.op.kind !== "links") {
      return []
    }
    return message.op.upsert.map(
      ({ extractionState, card }) =>
        `${extractionState} ${card?.fileCount ?? 0}`
    )
  })
  expect(views.slice(0, 3)).toEqual(["running 0", "running 1", "complete 2"])
})

it("stops at the daily limit before it calls the managed server", async () => {
  const account = await openAccount()
  await account.send("/api/data/usage")
  await runInDurableObject(account.stub, (_instance, state) => {
    const today = new Date().toISOString().slice(0, 10)
    state.storage.sql.exec(
      "INSERT INTO user_quota VALUES ('lynvo-plugin-server-operations', ?, 30)",
      today
    )
  })
  const id = await account.save("https://media.example/limit.mkv")
  await account.reaches(id, "failed")
  const [daily] = await account.usage()
  expect(daily).toMatchObject({ used: 30, limit: 30 })
})

it("keeps one operation id while it retries a temporary failure", async () => {
  const account = await openCustomAccount((_call, attempt) =>
    attempt === 1
      ? new Response("busy", { status: 503 })
      : extracted([playable("film.mkv")])
  )
  const id = await account.save("https://films.example/film")
  await account.reaches(id, "complete")
  expect(account.calls).toHaveLength(2)
  expect(new Set(account.calls.map((call) => call.operationId)).size).toBe(1)
  expect(account.calls[0]).toMatchObject({
    authorization: "Bearer server-key",
    body: {
      pluginId: "films",
      input: { kind: "source", sourceUrl: "https://films.example/film" },
    },
  })
})

it("does not retry an answer that will not change", async () => {
  const account = await openCustomAccount(() =>
    Response.json(
      { ok: false, error: { code: "SOURCE_NOT_FOUND", message: "Gone." } },
      { status: 404 }
    )
  )
  const id = await account.save("https://films.example/gone")
  await account.reaches(id, "failed")
  expect(account.calls).toHaveLength(1)
})

it.each([
  ["SOURCE_NOT_FOUND", 404, "This link no longer exists on the source site."],
  [
    "SOURCE_QUOTA_EXCEEDED",
    429,
    "The source site has used up its download limit for this file.",
  ],
  ["PERMANENT_FAILURE", 500, "The source site can’t provide this link."],
  ["RATE_LIMITED", 429, "The Plugin Server has reached its request limit."],
])("tells people why a link failed with %s", async (code, status, message) => {
  const account = await openCustomAccount(() =>
    Response.json({ ok: false, error: { code, message: "No." } }, { status })
  )
  const url = `https://films.example/${code}`
  await account.reaches(await account.save(url), "failed")
  expect(account.calls).toHaveLength(1)
  expect(await account.read(url)).toMatchObject({ extractionError: message })
})

it("retries a source that is down without blaming the Plugin Server", async () => {
  const account = await openCustomAccount(() =>
    Response.json(
      { ok: false, error: { code: "SOURCE_UNAVAILABLE", message: "Down." } },
      { status: 502 }
    )
  )
  const url = "https://films.example/down"
  await account.reaches(await account.save(url), "failed")
  expect(account.calls).toHaveLength(3)
  expect(await account.read(url)).toMatchObject({
    extractionError: "The source site isn’t working right now.",
  })
  await runInDurableObject(account.stub, (_instance, state) => {
    expect(
      state.storage.sql
        .exec("SELECT consecutive_failures FROM plugin_servers")
        .one()
    ).toEqual({ consecutive_failures: 0 })
  })
})

it("saves only the chosen video quality but lists every server", async () => {
  const names = ["film.2160p.mkv", "film.1080p.mkv", "extras.mkv"]
  const account = await openCustomAccount(() =>
    extracted(names.map((name) => playable(name)))
  )
  await account.send(
    "/api/settings/player",
    { videoQualities: ["1080p"] },
    "PATCH"
  )
  const open = async (kind: "source" | "node", isFolder?: boolean) => {
    const response = await account.send("/api/extract", {
      url: "https://films.example/show",
      kind,
      isFolder,
    })
    const { links } = await response.json<{
      links: Array<{ label: string }>
    }>()
    return links.map(({ label }) => label)
  }
  const wanted = names.slice(1)
  expect(await open("source")).toEqual(wanted)
  expect(await open("node", true)).toEqual(wanted)
  expect(await open("node")).toEqual(names)

  const url = "https://films.example/saved-show"
  await account.reaches(await account.save(url), "complete")
  expect((await account.read(url)).card?.fileCount).toBe(wanted.length)
})

it("keeps the server order and offers web pages for copying only", async () => {
  const account = await openCustomAccount(() =>
    extracted([
      playable("film.mkv", { autoPick: 1 }),
      { kind: "page", label: "Telegram", url: "https://t.example/film" },
    ])
  )
  const response = await account.send("/api/extract", {
    url: "https://films.example/film",
  })
  expect(await response.json()).toMatchObject({
    links: [
      { url: "https://cdn.example/film.mkv", autoPick: 1 },
      { nodeUrl: "https://t.example/film", copyOnly: true },
    ],
  })
})

it("reads a saved manifest again when it no longer fits the protocol", async () => {
  const account = await openCustomAccount(() =>
    extracted([playable("film.mkv")])
  )
  await runInDurableObject(account.stub, (_instance, state) => {
    state.storage.sql.exec("UPDATE plugin_servers SET manifest = '{}'")
  })
  const id = await account.save("https://films.example/film")
  await account.reaches(id, "complete")
  expect(account.calls).toHaveLength(1)
})

it("sends a domain the user assigned to the Plugin they chose", async () => {
  const account = await openCustomAccount(() =>
    extracted([playable("film.mkv")])
  )
  const servers = await account.send("/api/plugin-servers")
  const [{ id: pluginServerId }] = await servers.json<Array<{ id: string }>>()
  await account.send("/api/plugin-domains", {
    pluginServerId,
    pluginId: "films",
    domain: "my-films.example",
  })
  const id = await account.save("https://my-films.example/film")
  await account.reaches(id, "complete")
  expect(account.calls).toMatchObject([{ body: { pluginId: "films" } }])
})

it("covers every subdomain of an added domain but no lookalike", async () => {
  const account = await openCustomAccount(() =>
    extracted([playable("film.mkv")])
  )
  const servers = await account.send("/api/plugin-servers")
  const [{ id: pluginServerId }] = await servers.json<Array<{ id: string }>>()
  await account.send("/api/plugin-domains", {
    pluginServerId,
    pluginId: "films",
    domain: "www.my-films.example",
  })
  const urls = ["https://my-films.example/a", "https://new5.my-films.example/b"]
  const ids = await Promise.all(urls.map((url) => account.save(url)))
  await Promise.all(ids.map((id) => account.reaches(id, "complete")))
  expect(account.calls).toHaveLength(2)
  await account.send("/api/extract", {
    url: "https://not-my-films.example/c",
    kind: "source",
  })
  expect(account.calls).toHaveLength(2)
})

it("resolves the only mirror ahead of the first tap", async () => {
  const account = await openCustomAccount((call) =>
    call.body.input?.kind === "source"
      ? extracted([mirror("server-1")])
      : extracted([playable("film.mkv")])
  )
  const url = "https://films.example/film"
  const id = await account.save(url)
  await account.reaches(id, "complete")
  await account.tab.until(() =>
    account.tab.received.find(
      (message) =>
        message.type === "sync.delta" &&
        message.op.kind === "links" &&
        message.op.upsert.some(({ metaJson }) =>
          metaJson.includes("https://cdn.example/film.mkv")
        )
    )
  )
  expect(JSON.parse((await account.read(url)).metaJson)).toMatchObject({
    playback: {
      resolvedMirrors: {
        "https://mirrors.example/server-1": [
          { url: "https://cdn.example/film.mkv" },
        ],
      },
    },
  })
})

it("runs a tapped mirror and reports failures the client can read", async () => {
  const account = await openCustomAccount((call) =>
    call.body.input?.nodeUrl?.endsWith("/server-1")
      ? extracted([playable("film.mkv", { label: "🔥 480p⚡ HEVC" })])
      : Response.json(
          { ok: false, error: { code: "NODE_EXPIRED", message: "Expired." } },
          { status: 410 }
        )
  )
  const tap = (name: string) =>
    account.send("/api/extract", {
      url: `https://mirrors.example/${name}`,
      kind: "node",
    })
  const played = await tap("server-1")
  expect(await played.json()).toMatchObject({
    links: [{ url: "https://cdn.example/film.mkv", label: "480p HEVC" }],
  })
  const expired = await tap("server-2")
  expect(expired.status).toBe(422)
  expect(await expired.json()).toMatchObject({
    _tag: "ExtractionError",
    message: "NODE_EXPIRED",
    detail: "Expired.",
    status: 410,
  })
})

it("never sends a saved link to a private address", async () => {
  const account = await openCustomAccount(() => extracted([]))
  const responses = await Promise.all(
    ["http://127.0.0.1/a.mkv", "http://169.254.169.254/latest"].map((url) =>
      account.send("/api/extract", { url })
    )
  )
  expect(responses.map(({ status }) => status)).toEqual([422, 422])
  expect(account.calls).toEqual([])
})

it("adds less than 100 ms on top of the plugin server", async () => {
  const account = await openCustomAccount(async () => {
    await scheduler.wait(UPSTREAM_DELAY_MS)
    return extracted([playable("film.mkv")])
  })
  const durations: Array<number> = []
  const measure = async (run: number): Promise<void> => {
    if (run === MEDIAN_RUNS) {
      return
    }
    const startedAt = performance.now()
    const id = await account.save(`https://films.example/${run}`)
    await account.reaches(id, "complete")
    durations.push(performance.now() - startedAt - UPSTREAM_DELAY_MS)
    await measure(run + 1)
  }
  await measure(0)
  const median = durations.toSorted((a, b) => a - b)[
    Math.floor(MEDIAN_RUNS / 2)
  ]
  expect(median).toBeLessThan(OVERHEAD_LIMIT_MS)
})

it("logs how long each part took without logging the link", async () => {
  vi.spyOn(Math, "random").mockReturnValue(-1)
  onTestFinished(() => {
    vi.restoreAllMocks()
  })
  const logged = Promise.withResolvers<string>()
  vi.spyOn(console, "log").mockImplementation((line: unknown) => {
    if (String(line).includes('"route":"extract-link"')) {
      logged.resolve(String(line))
    }
  })
  const account = await openAccount()
  await account.save("https://media.example/folder/")
  const line = await logged.promise
  expect(JSON.parse(line)).toMatchObject({
    ok: true,
    saveReceivedMs: expect.any(Number),
    firstUpstreamByteMs: expect.any(Number),
    firstPlayableMs: expect.any(Number),
    upstreamMs: expect.any(Number),
  })
  expect(line).not.toContain("media.example")
})

it("keeps what happened on each open for the issue report", async () => {
  const account = await openCustomAccount((_call, count) =>
    count === 1
      ? extracted([playable("one.mkv")])
      : toProtocolErrorResponse(
          new ProtocolError("SOURCE_NOT_FOUND", "The file is gone.")
        )
  )
  const linkId = await account.save("https://films.example/film")
  await account.reaches(linkId, "complete")
  const url = "https://films.example/file-2"
  await account.send("/api/extract", { url, linkId, kind: "node" })
  const response = await account.send(`/api/data/links/${linkId}/debug-log`)
  const { entries } = await response.json<{ entries: Array<object> }>()
  expect(entries).toMatchObject([
    { outcome: "complete", nodeCount: 1 },
    {
      outcome: "failed",
      url,
      errorCode: "SOURCE_NOT_FOUND",
      detail: "The file is gone.",
      requestId: account.calls.at(-1)?.operationId,
    },
  ])
})

it("keeps using a server that answers with errors and pauses one that does not", async () => {
  const openRepeatedly = async (
    ...[extract]: Parameters<typeof openCustomAccount>
  ) => {
    const account = await openCustomAccount(extract)
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await account.send("/api/extract", {
        url: `https://films.example/file-${attempt}`,
      })
    }
    return account.calls.length
  }
  expect(
    await openRepeatedly(() =>
      toProtocolErrorResponse(
        new ProtocolError("TEMPORARY_FAILURE", "No links were found.")
      )
    )
  ).toBe(6)
  expect(
    await openRepeatedly(() => new Response("Bad gateway", { status: 502 }))
  ).toBeLessThan(6)
})
