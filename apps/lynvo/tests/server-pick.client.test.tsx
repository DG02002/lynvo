import { act } from "react"
import { createRoot } from "react-dom/client"
import type { Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { ResolvableContainerRow } from "~/components/save-list/resolvable-container-row"
import { clearLinkFailure } from "~/features/links/link-failures"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import { forgetServer } from "~/features/links/server-pick"
import type { ExtractedLink, LinkViewItem } from "~/features/links/types"
import { setPlayerPreferences } from "~/lib/player-utils"

const PAGE = "https://servers.example/file"

const playable = (name: string, autoPick?: number): ExtractedLink => ({
  id: name,
  label: name,
  url: `https://${name}.example/film.mkv`,
  type: "file",
  mediaNodeKind: "playable",
  autoPick,
})

const TELEGRAM: ExtractedLink = {
  id: "telegram",
  label: "telegram",
  nodeUrl: "https://servers.example/telegram",
  copyOnly: true,
  type: "folder",
  mediaNodeKind: "resolvable",
}

const SERVERS = [
  playable("second", 2),
  playable("first", 1),
  playable("unranked"),
  TELEGRAM,
]

const container: ExtractedLink = {
  id: "film",
  label: "Film.mkv",
  nodeUrl: PAGE,
  type: "folder",
  mediaNodeKind: "resolvable",
}

const item: LinkViewItem = {
  id: "film",
  url: PAGE,
  title: "Film.mkv",
  timestamp: 1,
  metadata: {
    schemaVersion: 3,
    source: {},
    extraction: { extractedLinks: [container], extractedAt: 1 },
    playback: { openedUrls: [] },
  },
}

let root: Root
let page: HTMLElement

const countAlerts = (text: string) =>
  [...page.querySelectorAll("[role=alert]")].filter(
    ({ textContent }) => textContent === text
  ).length

const isListOpen = () =>
  page.querySelector("[data-container-children]") !== null

const answerWithProblems = (problems: Record<string, string>) =>
  answerPick(async () =>
    Response.json({
      problems: Object.entries(problems).map(([name, code]) => ({
        url: `https://${name}.example/film.mkv`,
        code,
      })),
    })
  )

const clickRow = () =>
  act(async () => page.querySelector<HTMLElement>("[data-nav-key]")?.click())

const openRow = async (
  servers: Array<ExtractedLink> = SERVERS,
  accepted = false
) => {
  const play = vi.fn<LinkItemActions["play"]>(async () => ({ accepted }))
  const actions: LinkItemActions = {
    play,
    expandMirror: async () => servers,
    remove: vi.fn(),
    removeMany: vi.fn(),
    showLinks: vi.fn(),
    markOpened: vi.fn(),
    expandFolder: vi.fn(),
    softRefresh: vi.fn(),
    hardRefresh: vi.fn(),
    retry: vi.fn(),
  }
  await act(async () =>
    root.render(
      <ResolvableContainerRow
        item={item}
        link={container}
        actions={actions}
        onRemove={vi.fn()}
      />
    )
  )
  await clickRow()
  return play
}

const answerPick = (reply: () => Promise<Response>) => {
  const requests: Array<unknown> = []
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    requests.push(
      await new Request(new URL(input, "https://lynvo.example"), init).json()
    )
    return await reply()
  })
  return requests
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  page = document.createElement("div")
  root = createRoot(page)
  setPlayerPreferences({ autoPickServer: true })
  clearLinkFailure(PAGE)
  forgetServer("https://first.example/film.mkv")
  forgetServer("https://second.example/film.mkv")
})

afterEach(async () => {
  await act(async () => root.unmount())
  setPlayerPreferences({ autoPickServer: false })
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it("asks for the ranked servers in order and plays the one that works", async () => {
  const requests = answerPick(async () =>
    Response.json({
      picked: {
        url: "https://second.example/film.mkv",
        rangeRequest: "unsupported",
      },
    })
  )
  const play = await openRow()
  expect(play).toHaveBeenCalledOnce()
  expect(play.mock.calls[0][0]).toMatchObject({
    url: "https://second.example/film.mkv",
    label: "Film.mkv",
    rangeRequest: "unsupported",
  })
  expect(requests).toEqual([
    {
      servers: [
        { url: "https://first.example/film.mkv" },
        { url: "https://second.example/film.mkv" },
      ],
    },
  ])
  expect(page.textContent).not.toContain("telegram")
})

it("shows the reason on the item when the picked server turns out broken", async () => {
  vi.stubGlobal("fetch", async (input: string) =>
    Response.json(
      input.includes("/pick")
        ? {
            picked: {
              url: "https://first.example/film.mkv",
              rangeRequest: "supported",
            },
          }
        : { problem: "SOURCE_NOT_FOUND" }
    )
  )
  await openRow(SERVERS, true)
  expect(countAlerts("This link no longer exists on the source site.")).toBe(1)
  expect(isListOpen()).toBe(false)
})

it("plays the same server again without checking it twice", async () => {
  const requests = answerPick(async () =>
    Response.json({
      picked: {
        url: "https://steady.example/film.mkv",
        rangeRequest: "supported",
      },
    })
  )
  const servers = [playable("steady", 1), playable("spare", 2)]
  const play = await openRow(servers)
  await clickRow()
  await clickRow()
  expect(play).toHaveBeenCalledTimes(3)
  expect(requests).toHaveLength(1)

  forgetServer("https://steady.example/film.mkv")
  await clickRow()
  await clickRow()
  expect(requests).toHaveLength(2)
})

it("keeps the error on the item and the list closed when every server is down", async () => {
  const requests = answerWithProblems({
    first: "SOURCE_DENIED",
    second: "SOURCE_QUOTA_EXCEEDED",
  })
  const servers = [playable("first", 1), playable("second", 2), TELEGRAM]
  const play = await openRow(servers)
  const message = "Every server for this file is down. Try again tomorrow."
  expect(countAlerts(message)).toBe(1)
  expect(isListOpen()).toBe(false)

  await clickRow()
  expect(requests).toHaveLength(1)
  expect(isListOpen()).toBe(true)
  expect(countAlerts(message)).toBe(1)
  expect(countAlerts("This server is down.")).toBe(1)
  expect(countAlerts("This server’s download limit is used up.")).toBe(1)
  expect(play).not.toHaveBeenCalled()
})

it.each([
  [
    "a used-up limit",
    [playable("first", 1)],
    { first: "SOURCE_QUOTA_EXCEEDED" },
    "The download limit for this file is used up. Try again tomorrow.",
  ],
  [
    "a removed file",
    [playable("first", 1), TELEGRAM],
    { first: "SOURCE_NOT_FOUND" },
    "The file was removed from its servers.",
  ],
  [
    "other servers left to choose",
    SERVERS,
    { first: "SOURCE_DENIED", second: "SOURCE_DENIED" },
    "The main servers aren’t working. Open this file to choose another.",
  ],
])("names %s", async (_name, servers, problems, message) => {
  answerWithProblems(problems)
  await openRow(servers)
  expect(countAlerts(message)).toBe(1)
})

it.each([true, false])(
  "checks a file's only server before playing it (automatic pick: %s)",
  async (autoPickServer) => {
    setPlayerPreferences({ autoPickServer })
    const requests = answerWithProblems({ unranked: "SOURCE_DENIED" })
    const play = await openRow([playable("unranked")])
    expect(requests).toEqual([
      { servers: [{ url: "https://unranked.example/film.mkv" }] },
    ])
    expect(play).not.toHaveBeenCalled()
    expect(
      countAlerts("Every server for this file is down. Try again tomorrow.")
    ).toBe(1)
  }
)

it("clears the error once the file plays", async () => {
  answerWithProblems({ first: "SOURCE_DENIED", second: "SOURCE_DENIED" })
  await openRow()
  await clickRow()
  expect(page.querySelectorAll("[role=alert]")).toHaveLength(3)
  vi.stubGlobal("fetch", async (input: string) =>
    Response.json(
      input.includes("/pick")
        ? {
            picked: {
              url: "https://first.example/film.mkv",
              rangeRequest: "supported",
            },
          }
        : {}
    )
  )
  clearLinkFailure(PAGE)
  await openRow(SERVERS, true)
  expect(page.querySelectorAll("[role=alert]")).toHaveLength(0)
})

it("does not call servers dead when they could not be checked", async () => {
  vi.spyOn(console, "error").mockReturnValue()
  answerPick(() => Promise.reject(new TypeError("offline")))
  await openRow()
  expect(page.textContent).toContain("servers couldn’t be checked")
  expect(countAlerts("This server is down.")).toBe(0)
})

it("only lists the servers while the setting is off", async () => {
  setPlayerPreferences({ autoPickServer: false })
  const requests = answerPick(async () => Response.json({}))
  const play = await openRow()
  expect(page.textContent).toContain("telegram")
  expect(requests).toEqual([])
  expect(play).not.toHaveBeenCalled()
})
