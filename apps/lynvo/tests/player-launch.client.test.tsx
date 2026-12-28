import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { playerPreferencesSchema } from "~shared/player-preferences"

import { openInSpecificPlayer, PLAYER_DEFINITIONS } from "~/lib/player-utils"

const MEDIA = { url: "https://files.example/movie.mkv" }
const PRO = "com.mxtech.videoplayer.pro"
const FREE = "com.mxtech.videoplayer.ad"

const launched: Array<string> = []

const recordLaunch = (event: MouseEvent) => {
  event.preventDefault()
  const address = document.querySelector("a")?.href ?? ""
  launched.push(/package=([^;]+)/.exec(address)?.[1] ?? "")
}

const checks = new Set<() => void>()
const checkLaunch = () => {
  const [check] = checks
  if (check) {
    checks.delete(check)
    check()
  }
}
const open = (id: string) => {
  const player = PLAYER_DEFINITIONS.find((candidate) => candidate.id === id)
  if (!player) {
    throw new Error(`Unknown player ${id}`)
  }
  return openInSpecificPlayer(MEDIA, player, (check) => {
    checks.add(check)
    return () => {
      checks.delete(check)
    }
  })
}

const leavePage = () => window.dispatchEvent(new Event("blur"))

beforeEach(() => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Android")
  vi.spyOn(document, "hasFocus").mockReturnValue(true)
  localStorage.clear()
  launched.length = 0
  document.addEventListener("click", recordLaunch)
})

afterEach(() => {
  document.removeEventListener("click", recordLaunch)
  checks.clear()
  vi.restoreAllMocks()
})

it("opens MX Player Pro and stops there when it is installed", () => {
  open("mx")
  leavePage()
  checkLaunch()
  expect(launched).toEqual([PRO])
})

it("falls back to MX Player and goes straight to it next time", () => {
  open("mx")
  checkLaunch()
  leavePage()
  expect(launched).toEqual([PRO, FREE])
  open("mx")
  leavePage()
  expect(launched).toEqual([PRO, FREE, FREE])
})

it("tries MX Player Pro again after neither app opened", () => {
  open("mx")
  checkLaunch()
  checkLaunch()
  open("mx")
  leavePage()
  expect(launched).toEqual([PRO, FREE, PRO])
})

it("tries one app for the other players", () => {
  open("vlc")
  checkLaunch()
  expect(launched).toEqual(["org.videolan.vlc"])
})

it("offers MX Player once and keeps an old Pro choice", () => {
  expect(PLAYER_DEFINITIONS.map(({ id }) => id)).toEqual([
    "just",
    "vlc",
    "mpv",
    "mx",
  ])
  expect(
    playerPreferencesSchema.parse({ rangeSupportedPlayerId: "mx-pro" })
  ).toMatchObject({ rangeSupportedPlayerId: "mx" })
})
