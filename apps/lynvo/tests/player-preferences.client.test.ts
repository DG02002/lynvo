import { afterEach, expect, it } from "vitest"

import { receivePlayerPreferences } from "~/lib/player-preferences-sync"
import { getPlayerPreferences, setPlayerPreferences } from "~/lib/player-utils"

afterEach(() => receivePlayerPreferences({}))

it("drops a value saved on this device that the account never chose", () => {
  setPlayerPreferences({
    rangeSupportedPlayerId: "mpv",
    videoQualities: ["1080p"],
  })
  receivePlayerPreferences({ videoQualities: ["1080p"] })
  expect(getPlayerPreferences()).toMatchObject({
    rangeSupportedPlayerId: "just",
    videoQualities: ["1080p"],
  })
})
