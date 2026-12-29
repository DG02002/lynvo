import {
  readStorageItem,
  removeStorageItem,
  writeStorageItem,
} from "./browser-storage"

const PENDING_SHARE_KEY = "lynvo:pending-share"
const PENDING_SHARE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000
const MAX_SHARED_URL_LENGTH = 4096
const FIRST_URL = /https?:\/\/[^\s<>"']+/i

const parseSharedUrl = (value: string | null): string | undefined => {
  const match = value?.match(FIRST_URL)?.[0].replace(/[.,!?;:]+$/, "")
  return match && match.length <= MAX_SHARED_URL_LENGTH && URL.canParse(match)
    ? new URL(match).href
    : undefined
}

const readSharedHash = (hash: string): string | undefined =>
  parseSharedUrl(new URLSearchParams(hash.slice(1)).get("share"))

const removeFromAddressBar = (parameters: ReadonlyArray<string>): void => {
  const url = new URL(window.location.href)
  for (const parameter of parameters) {
    url.searchParams.delete(parameter)
  }
  window.history.replaceState(
    window.history.state,
    "",
    `${url.pathname}${url.search}`
  )
}

export const keepSharedLinkForSignIn = (): void => {
  const url = readSharedHash(window.location.hash)
  if (!url) {
    return
  }
  rememberShare(url)
  removeFromAddressBar([])
}
const rememberShare = (url: string) => {
  const pending = new URLSearchParams({
    url,
    expires: String(Date.now() + PENDING_SHARE_LIFETIME_MS),
  })
  writeStorageItem(PENDING_SHARE_KEY, pending.toString())
}

const takePendingShare = (): string | undefined => {
  const pending = new URLSearchParams(readStorageItem(PENDING_SHARE_KEY) ?? "")

  if (Number(pending.get("expires")) > Date.now()) {
    return parseSharedUrl(pending.get("url"))
  }
  if (pending.has("url")) {
    removeStorageItem(PENDING_SHARE_KEY)
  }
  return undefined
}

export const takeSharedLink = (): string | undefined => {
  const { hash, search } = window.location
  const query = new URLSearchParams(search)
  const isInAddressBar =
    query.has("url") || query.has("text") || hash.startsWith("#share=")
  const url =
    readSharedHash(hash) ??
    parseSharedUrl(query.get("url")) ??
    parseSharedUrl(query.get("text"))
  if (url) {
    rememberShare(url)
  }
  if (isInAddressBar) {
    removeFromAddressBar(["url", "text", "title"])
  }
  return url ?? takePendingShare()
}

export const takeSavedLinkId = (): string | undefined => {
  const savedId = new URLSearchParams(window.location.search).get("saved")
  if (!savedId) {
    return undefined
  }
  removeFromAddressBar(["saved"])
  return savedId
}

export const clearPendingShare = (saved?: string) => {
  if (!saved || parseSharedUrl(saved) === takePendingShare()) {
    removeStorageItem(PENDING_SHARE_KEY)
  }
}
