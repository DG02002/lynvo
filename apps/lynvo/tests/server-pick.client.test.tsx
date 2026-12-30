import { act } from "react"
import { createRoot } from "react-dom/client"
import type { Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { ResolvableContainerRow } from "~/components/save-list/resolvable-container-row"
import { clearLinkFailure } from "~/features/links/link-failures"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import { forgetServer, getServerName } from "~/features/links/server-pick"
import type { ExtractedLink, LinkViewItem } from "~/features/links/types"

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

interface Problem {
  readonly code: string
}

const toProblems = (problems: Record<string, Problem>) =>
  Object.entries(problems).map(([name, problem]) => ({
    url: `https://${name}.example/film.mkv`,
    code: problem.code,
  }))

const answerWithProblems = (problems: Record<string, Problem>) =>
  answerPick(async () => Response.json({ problems: toProblems(problems) }))

const clickRow = () =>
  act(async () => page.querySelector<HTMLElement>("[data-nav-key]")?.click())

const renderRow = async ({
  servers = SERVERS,
  accepted = false,
  expandMirror = async () => servers,
  link = container,
}: {
  servers?: Array<ExtractedLink>
  accepted?: boolean
  expandMirror?: LinkItemActions["expandMirror"]
  link?: ExtractedLink
}) => {
  const play = vi.fn<LinkItemActions["play"]>(async () => ({ accepted }))
  const actions: LinkItemActions = {
    play,
    expandMirror,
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
        link={link}
        actions={actions}
        onRemove={vi.fn()}
      />
    )
  )
  return play
}

const openRow = async (
  servers?: Array<ExtractedLink>,
  accepted?: boolean,
  expandMirror?: LinkItemActions["expandMirror"]
) => {
  const play = await renderRow({ servers, accepted, expandMirror })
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
  clearLinkFailure(PAGE)
  forgetServer("https://unranked.example/film.mkv")
  forgetServer("https://first.example/film.mkv")
  forgetServer("https://second.example/film.mkv")
})

afterEach(async () => {
  await act(async () => root.unmount())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it("asks for the ranked servers first and plays the one that works without a message", async () => {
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
        { url: "https://unranked.example/film.mkv" },
      ],
    },
  ])
  expect(page.querySelector("[role=status], [role=alert]")).toBeNull()
  expect(page.textContent).not.toMatch(/first|second/)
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
  expect(countAlerts("first no longer has this file.")).toBe(1)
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

it("says on the item what went wrong with each server", async () => {
  const requests = answerWithProblems({
    first: { code: "SOURCE_NOT_FOUND" },
    second: { code: "SOURCE_QUOTA_EXCEEDED" },
    unranked: { code: "WEB_PAGE" },
  })
  const play = await openRow()
  expect(play).not.toHaveBeenCalled()
  expect(
    countAlerts(
      [
        "first no longer has this file.",
        "second has used up its download limit for this file.",
        "unranked sent a web page instead of the video.",
      ].join("\n")
    )
  ).toBe(1)
  expect(page.querySelectorAll("[data-nav-key]")).toHaveLength(1)

  await clickRow()
  expect(requests.length).toBeGreaterThan(1)
})

it.each([
  ["SOURCE_DENIED", "refused to send this file."],
  ["LINK_REJECTED", "doesn’t accept its own link to this file."],
  ["A_NEW_PROBLEM", "couldn’t send this file."],
])("explains %s", async (code, reason) => {
  answerWithProblems({ unranked: { code } })
  await openRow([playable("unranked")])
  expect(countAlerts(`unranked ${reason}`)).toBe(1)
})

it("loads new links when the saved ones stop working", async () => {
  const reloads: Array<boolean | undefined> = []
  answerPick(async () =>
    Response.json(
      reloads.includes(true)
        ? {
            picked: {
              url: "https://renewed.example/film.mkv",
              rangeRequest: "supported",
            },
          }
        : {
            problems: toProblems({
              first: { code: "SOURCE_NOT_FOUND" },
            }),
          }
    )
  )
  const load: LinkItemActions["expandMirror"] = async (
    _itemUrl,
    _target,
    options
  ) => {
    reloads.push(options?.bypassCache)
    return [playable(options?.bypassCache ? "renewed" : "first", 1)]
  }
  await openRow([], false, load)
  expect(countAlerts("first no longer has this file.")).toBe(1)
  const play = await openRow([], false, load)
  expect(reloads).toEqual([false, false, true])
  expect(play.mock.calls[0][0]).toMatchObject({
    url: "https://renewed.example/film.mkv",
  })
  expect(page.querySelectorAll("[role=alert]")).toHaveLength(0)
})

it("opens a server that needs another step", async () => {
  answerPick(async () =>
    Response.json({
      picked: {
        url: "https://nested.example/film.mkv",
        rangeRequest: "supported",
      },
    })
  )
  const nested: ExtractedLink = {
    ...TELEGRAM,
    label: "Slow lane",
    copyOnly: undefined,
  }
  const play = await openRow([], false, async (_itemUrl, target) =>
    target === PAGE ? [nested] : [playable("nested", 1)]
  )
  expect(play.mock.calls[0][0]).toMatchObject({
    url: "https://nested.example/film.mkv",
  })
  expect(page.textContent).not.toContain("Slow lane")
})

it("names the web pages when nothing else is offered", async () => {
  await openRow([TELEGRAM])
  expect(
    countAlerts(
      "This file is only on web pages that Lynvo can’t play: telegram."
    )
  ).toBe(1)
})

it("clears the error once the file plays", async () => {
  answerWithProblems({ first: { code: "SOURCE_DENIED" } })
  await openRow()
  expect(page.querySelectorAll("[role=alert]")).toHaveLength(1)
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
  await openRow(SERVERS, true)
  expect(page.querySelectorAll("[role=alert]")).toHaveLength(0)
})

it("does not call servers dead when they could not be checked", async () => {
  vi.spyOn(console, "error").mockReturnValue()
  answerPick(() => Promise.reject(new TypeError("offline")))
  await openRow()
  expect(page.textContent).toContain("servers couldn’t be checked")
  expect(page.textContent).not.toContain("first:")
})

it.each([
  [
    "played",
    () =>
      Response.json({
        picked: {
          url: "https://first.example/film.mkv",
          rangeRequest: "supported",
        },
      }),
  ],
  [
    "failed",
    () =>
      Response.json({ problems: toProblems({ first: { code: "WEB_PAGE" } }) }),
  ],
])("looks clicked and no longer new after it %s", async (name, reply) => {
  answerPick(async () => reply())
  const link = { ...container, nodeUrl: `${PAGE}/${name}` }
  await renderRow({ servers: [playable("first", 1)], link })
  const button = () => page.querySelector<HTMLElement>("[data-nav-key]")
  expect(page.textContent).toContain("New")
  expect(button()?.className).not.toContain("bg-foreground/5")
  await clickRow()
  expect(page.textContent).not.toContain("New")
  expect(button()?.className).toContain("bg-foreground/5")
  clearLinkFailure(link.nodeUrl)
})

it.each([
  ["Play from CF Server (4.43 GB)", "CF Server"],
  ["Download from Drive [700 MB]", "Drive"],
  ["Play from Comet Server [10 Gbps]", "Comet Server [10 Gbps]"],
])("shows the server %s as %s", (label, name) => {
  expect(getServerName({ ...playable("first", 1), label })).toBe(name)
})

it("asks for a file’s servers only once the row is chosen", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ problems: [] }))
  const load = vi.fn<LinkItemActions["expandMirror"]>(async () => [
    playable("first", 1),
  ])
  await renderRow({ expandMirror: load })
  vi.useFakeTimers()
  const row = page.querySelector<HTMLElement>("[data-nav-key]")
  await act(async () => {
    row?.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }))
    row?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }))
    row?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }))
    await vi.advanceTimersByTimeAsync(1000)
  })
  vi.useRealTimers()
  expect(load).not.toHaveBeenCalled()

  await clickRow()
  expect(load).toHaveBeenCalledOnce()
})
