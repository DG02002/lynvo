import { act } from "react"
import { createRoot } from "react-dom/client"
import type { Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { ResolvableContainerRow } from "~/components/save-list/resolvable-container-row"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import { forgetPick, forgetPickedServer } from "~/features/links/server-pick"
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

const countNotWorking = () => page.textContent.split("Not working").length - 1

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
        isResolving={false}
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
  forgetPick(SERVERS)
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

it("opens the server list when the picked server turns out broken", async () => {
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
  await act(() =>
    vi.waitFor(() => expect(page.textContent).toContain("telegram"))
  )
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

  forgetPickedServer("https://steady.example/film.mkv")
  await clickRow()
  await clickRow()
  expect(requests).toHaveLength(2)
})

it("shows every server and says so when none of them works", async () => {
  answerPick(async () => Response.json({}))
  const play = await openRow([
    ...SERVERS,
    { ...playable("known-dead", 3), status: "down" },
  ])
  expect(page.textContent).toContain("none of them is working")
  expect(countNotWorking()).toBe(3)
  for (const { label } of SERVERS) {
    expect(page.textContent).toContain(label)
  }
  expect(play).not.toHaveBeenCalled()
})

it("does not call servers dead when they could not be checked", async () => {
  vi.spyOn(console, "error").mockReturnValue()
  answerPick(() => Promise.reject(new TypeError("offline")))
  await openRow()
  expect(page.textContent).toContain("couldn’t check the servers")
  expect(countNotWorking()).toBe(0)
})

it("only lists the servers while the setting is off", async () => {
  setPlayerPreferences({ autoPickServer: false })
  const requests = answerPick(async () => Response.json({}))
  const play = await openRow()
  expect(page.textContent).toContain("telegram")
  expect(requests).toEqual([])
  expect(play).not.toHaveBeenCalled()
})
