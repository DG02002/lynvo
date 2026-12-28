import {
  MAX_SERVERS_TO_PICK_FROM,
  serverPickResponseSchema,
} from "~shared/server-pick"

import { requestJson } from "~/lib/api/client"

import type { ExtractedLink } from "./types"

const PICK_TIMEOUT_MS = 8000
const WORKING_SERVER_MEMORY_MS = 10 * 60 * 1000
const FAILED_PICK_MEMORY_MS = 2 * 60 * 1000
const REMEMBERED_PICKS_LIMIT = 200

export type ServerPick =
  | { readonly kind: "picked"; readonly server: ExtractedLink }
  | { readonly kind: "none"; readonly triedUrls: ReadonlySet<string> }
  | { readonly kind: "unchecked" }

const getRankedServers = (
  links: ReadonlyArray<ExtractedLink>
): Array<ExtractedLink & { url: string }> =>
  links
    .flatMap((link) =>
      link.autoPick !== undefined && link.url
        ? [{ ...link, url: link.url }]
        : []
    )
    .toSorted((first, second) => (first.autoPick ?? 0) - (second.autoPick ?? 0))
    .slice(0, MAX_SERVERS_TO_PICK_FROM)

const rememberedPicks = new Map<
  string,
  { readonly pick: ServerPick; readonly until: number }
>()

const getPickKey = (servers: ReadonlyArray<{ readonly url: string }>): string =>
  servers.map(({ url }) => url).join("\n")

const rememberPick = (key: string, pick: ServerPick): ServerPick => {
  if (rememberedPicks.size >= REMEMBERED_PICKS_LIMIT) {
    rememberedPicks.clear()
  }
  const memoryMs =
    pick.kind === "picked" ? WORKING_SERVER_MEMORY_MS : FAILED_PICK_MEMORY_MS
  rememberedPicks.set(key, { pick, until: Date.now() + memoryMs })
  return pick
}

export const getRememberedPick = (
  links: ReadonlyArray<ExtractedLink>
): ServerPick | undefined => {
  const remembered = rememberedPicks.get(getPickKey(getRankedServers(links)))
  return remembered && remembered.until > Date.now()
    ? remembered.pick
    : undefined
}

export const forgetPick = (links: ReadonlyArray<ExtractedLink>): void => {
  rememberedPicks.delete(getPickKey(getRankedServers(links)))
}

export const forgetPickedServer = (serverUrl: string): void => {
  for (const [key, { pick }] of rememberedPicks) {
    if (pick.kind === "picked" && pick.server.url === serverUrl) {
      rememberedPicks.delete(key)
    }
  }
}

export const pickServer = async (
  links: ReadonlyArray<ExtractedLink>
): Promise<ServerPick | undefined> => {
  const remembered = getRememberedPick(links)
  if (remembered) {
    return remembered
  }
  const ranked = getRankedServers(links)
  if (ranked.length === 0) {
    return undefined
  }
  const key = getPickKey(ranked)
  const servers = ranked.flatMap(({ url, rangeRequest, status }) =>
    status === "down" ? [] : [{ url, rangeRequest }]
  )
  const none: ServerPick = {
    kind: "none",
    triedUrls: new Set(ranked.map(({ url }) => url)),
  }
  if (servers.length === 0) {
    return rememberPick(key, none)
  }
  try {
    const { picked } = await requestJson(
      "/api/playback/pick",
      { method: "POST", payload: { servers }, timeoutMs: PICK_TIMEOUT_MS },
      serverPickResponseSchema
    )
    const server = ranked.find(({ url }) => url === picked?.url)
    return rememberPick(
      key,
      picked && server
        ? {
            kind: "picked",
            server: { ...server, rangeRequest: picked.rangeRequest },
          }
        : none
    )
  } catch (error) {
    console.error("Failed to check the servers", error)
    return { kind: "unchecked" }
  }
}
