import { list, text } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { useSyncExternalStore } from "react"

import { readStorageJson, writeStorageItem } from "~/lib/browser-storage"
import { createExternalStore } from "~/lib/external-store"

const STORAGE_KEY = "lynvo-clicked-links:v1"
const MAX_CLICKED_LINKS = 1000

const clickedLinksStore = createExternalStore<ReadonlySet<string>>(
  new Set(readStorageJson(STORAGE_KEY, list(text)))
)

export const rememberLinkClick = (target: string): void => {
  const others = [...clickedLinksStore.getSnapshot()].filter(
    (clicked) => clicked !== target
  )
  const clickedLinks = [...others, target].slice(-MAX_CLICKED_LINKS)
  clickedLinksStore.set(new Set(clickedLinks))
  writeStorageItem(STORAGE_KEY, JSON.stringify(clickedLinks))
}

export const useWasLinkClicked = (target: string | undefined): boolean => {
  const snapshot = () => clickedLinksStore.getSnapshot().has(target ?? "")
  return useSyncExternalStore(clickedLinksStore.subscribe, snapshot, snapshot)
}
