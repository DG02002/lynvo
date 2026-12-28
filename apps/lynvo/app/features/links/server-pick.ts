import {
  MAX_SERVERS_TO_PICK_FROM,
  serverPickResponseSchema,
} from "~shared/server-pick"

import { requestJson } from "~/lib/api/client"

import type { ExtractedLink } from "./types"

const PICK_TIMEOUT_MS = 8000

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

export const pickServer = async (
  links: ReadonlyArray<ExtractedLink>
): Promise<ServerPick | undefined> => {
  const ranked = getRankedServers(links)
  if (ranked.length === 0) {
    return undefined
  }
  const servers = ranked.flatMap(({ url, rangeRequest, status }) =>
    status === "down" ? [] : [{ url, rangeRequest }]
  )
  const none: ServerPick = {
    kind: "none",
    triedUrls: new Set(ranked.map(({ url }) => url)),
  }
  if (servers.length === 0) {
    return none
  }
  try {
    const { picked } = await requestJson(
      "/api/playback/pick",
      { method: "POST", payload: { servers }, timeoutMs: PICK_TIMEOUT_MS },
      serverPickResponseSchema
    )
    const server = ranked.find(({ url }) => url === picked?.url)
    return picked && server
      ? {
          kind: "picked",
          server: { ...server, rangeRequest: picked.rangeRequest },
        }
      : none
  } catch (error) {
    console.error("Failed to check the servers", error)
    return { kind: "unchecked" }
  }
}
