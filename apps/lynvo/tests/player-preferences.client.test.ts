import { afterEach, expect, it } from "vitest"

import { receivePlayerPreferences } from "~/lib/player-preferences-sync"
import { getPlayerPreferences, setPlayerPreferences } from "~/lib/player-utils"

afterEach(() => receivePlayerPreferences({}))

it("picks servers automatically until the account turns it off", () => {
  expect(getPlayerPreferences().autoPickServer).toBe(true)
  receivePlayerPreferences({ autoPickServer: false })
  expect(getPlayerPreferences().autoPickServer).toBe(false)
})

it("drops a value saved on this device that the account never chose", () => {
  setPlayerPreferences({ autoPickServer: false, videoQualities: ["1080p"] })
  receivePlayerPreferences({ videoQualities: ["1080p"] })
  expect(getPlayerPreferences()).toMatchObject({
    autoPickServer: true,
    videoQualities: ["1080p"],
  })
})
