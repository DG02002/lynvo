import { nonempty, struct } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { useSyncExternalStore } from "react"
import type { RemotePlaybackIntent } from "~shared/realtime-messages"

import {
  readStorageJson,
  removeStorageItem,
  writeStorageItem,
} from "~/lib/browser-storage"
import { createExternalStore } from "~/lib/external-store"
import { pageReceiverId, sendToServer } from "~/lib/realtime/client"
import {
  showErrorToast,
  showInfoToast,
  showSuccessToast,
} from "~/lib/toast-notifications"
import { getUserFacingErrorMessage } from "~/lib/user-facing-error"

import { client } from "../api/client"
import { createRemotePlayController } from "./controller"
import type { RemotePlayOutcome } from "./controller"

const TARGET_STORAGE_KEY = "lynvo:remote-play-target:v1"
const targetSchema = struct({ id: nonempty, name: nonempty })

type PlaybackOpener = (
  intent: RemotePlaybackIntent
) => Promise<{ readonly accepted: boolean }>

const opener = createExternalStore<PlaybackOpener | undefined>(undefined)

export const setRemotePlaybackOpener = opener.set

const notify = (outcome: RemotePlayOutcome): void => {
  switch (outcome.type) {
    case "connected":
      showSuccessToast({ title: `Connected to ${outcome.deviceName}` })
      break
    case "disconnected":
      showInfoToast({ title: "Remote Play disconnected" })
      break
    case "send-failed":
      showErrorToast({
        title: "Couldn’t send the Remote Play command",
        description: getUserFacingErrorMessage(
          outcome.error,
          "Check the connection, then try again."
        ),
      })
      break
    case "delivery-failed":
      showErrorToast({
        title: "Remote Play couldn’t open this link.",
        description: outcome.message,
      })
      break
    case "open-failed":
      showErrorToast({ title: "Remote Play couldn’t open this link." })
      break
    default:
      break
  }
}

export const remotePlay = createRemotePlayController({
  receiverId: pageReceiverId,
  send: sendToServer,
  postPlay: async (payload) => {
    await client.remote.play({ payload })
  },
  open: async (intent) =>
    (await opener.getSnapshot()?.(intent)) ?? { accepted: false },
  loadTarget: () => readStorageJson(TARGET_STORAGE_KEY, targetSchema),
  saveTarget: (target) =>
    target
      ? writeStorageItem(TARGET_STORAGE_KEY, JSON.stringify(target))
      : removeStorageItem(TARGET_STORAGE_KEY),
  notify,
})

export const useRemotePlay = () =>
  useSyncExternalStore(
    remotePlay.subscribe,
    remotePlay.getState,
    remotePlay.getState
  )
