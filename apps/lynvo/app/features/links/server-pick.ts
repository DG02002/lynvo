import {
  MAX_SERVERS_TO_PICK_FROM,
  serverPickResponseSchema,
} from "~shared/server-pick"
import type { ServerProblem } from "~shared/server-pick"

import { requestJson } from "~/lib/api/client"

import { isPlayableLinkFresh } from "./link-playback-metadata"
import { getMediaNodeInteractionState } from "./media-node-interaction"
import type { ExtractedLink } from "./types"

const PICK_TIMEOUT_MS = 8000
const WORKING_SERVER_MEMORY_MS = 10 * 60 * 1000
const REMEMBERED_SERVERS_LIMIT = 200

type ServerLink = ExtractedLink & { readonly url: string }

type ServerPick =
  | { readonly kind: "picked"; readonly server: ExtractedLink }
  | { readonly kind: "none"; readonly problems: Array<ServerProblem> }
  | { readonly kind: "unchecked" }

export const isMirrorAvailable = (mirror: ExtractedLink): boolean =>
  mirror.status !== "down" && isPlayableLinkFresh(mirror)

export const isPlayableHttpLink = (link: ExtractedLink): link is ServerLink =>
  getMediaNodeInteractionState(link).kind === "playable" &&
  link.url !== undefined &&
  /^https?:\/\//i.test(link.url)

export const getSinglePlayableMirror = (
  mirrors: ReadonlyArray<ExtractedLink>
): ServerLink | undefined => {
  const [first, ...others] = mirrors.filter(isMirrorAvailable)
  return first && others.length === 0 && isPlayableHttpLink(first)
    ? first
    : undefined
}

export const getServersToTry = (
  links: ReadonlyArray<ExtractedLink>,
  canPickServer: boolean
): Array<ServerLink> => {
  const single = getSinglePlayableMirror(links)
  if (single) {
    return [single]
  }
  if (!canPickServer) {
    return []
  }
  return links
    .filter(isPlayableHttpLink)
    .filter(({ autoPick }) => autoPick !== undefined)
    .toSorted((first, second) => (first.autoPick ?? 0) - (second.autoPick ?? 0))
    .slice(0, MAX_SERVERS_TO_PICK_FROM)
}

const rememberedServers = new Map<
  string,
  { readonly server: ExtractedLink; readonly until: number }
>()

const getServersKey = (servers: ReadonlyArray<ServerLink>): string =>
  servers.map(({ url }) => url).join("\n")

export const getRememberedServer = (
  servers: ReadonlyArray<ServerLink>
): ExtractedLink | undefined => {
  const remembered = rememberedServers.get(getServersKey(servers))
  return remembered && remembered.until > Date.now()
    ? remembered.server
    : undefined
}

const rememberServer = (key: string, server: ExtractedLink): void => {
  if (rememberedServers.size >= REMEMBERED_SERVERS_LIMIT) {
    rememberedServers.clear()
  }
  rememberedServers.set(key, {
    server,
    until: Date.now() + WORKING_SERVER_MEMORY_MS,
  })
}

export const forgetServers = (servers: ReadonlyArray<ServerLink>): void => {
  rememberedServers.delete(getServersKey(servers))
}

export const forgetServer = (serverUrl: string): void => {
  for (const [key, { server }] of rememberedServers) {
    if (server.url === serverUrl) {
      rememberedServers.delete(key)
    }
  }
}

export const pickServer = async (
  servers: ReadonlyArray<ServerLink>
): Promise<ServerPick> => {
  const remembered = getRememberedServer(servers)
  if (remembered) {
    return { kind: "picked", server: remembered }
  }
  try {
    const { picked, problems = [] } = await requestJson(
      "/api/playback/pick",
      {
        method: "POST",
        payload: {
          servers: servers.map(({ url, rangeRequest }) => ({
            url,
            rangeRequest,
          })),
        },
        timeoutMs: PICK_TIMEOUT_MS,
      },
      serverPickResponseSchema
    )
    const link = servers.find(({ url }) => url === picked?.url)
    if (!picked || !link) {
      return { kind: "none", problems }
    }
    const server = { ...link, rangeRequest: picked.rangeRequest }
    rememberServer(getServersKey(servers), server)
    return { kind: "picked", server }
  } catch (error) {
    console.error("Failed to check the servers", error)
    return { kind: "unchecked" }
  }
}

const SERVER_PROBLEM_MESSAGES = new Map([
  ["SOURCE_NOT_FOUND", "This server no longer has the file."],
  ["SOURCE_QUOTA_EXCEEDED", "This server’s download limit is used up."],
])

export const describeServerProblem = (code?: string): string =>
  SERVER_PROBLEM_MESSAGES.get(code ?? "") ?? "This server is down."

const FILE_PROBLEM_MESSAGES = new Map([
  ["SOURCE_NOT_FOUND", "The file was removed from its servers."],
  [
    "SOURCE_QUOTA_EXCEEDED",
    "The download limit for this file is used up. Try again tomorrow.",
  ],
])

export const describeFailedPick = (
  pick: Exclude<ServerPick, { kind: "picked" }>,
  links: ReadonlyArray<ExtractedLink>
): string => {
  if (pick.kind === "unchecked") {
    return "The servers couldn’t be checked. Check your connection, then try again."
  }
  const triedUrls = new Set(pick.problems.map(({ url }) => url))
  const hasUntriedServer = links.some(
    (link) =>
      !link.copyOnly &&
      isMirrorAvailable(link) &&
      !triedUrls.has(link.url ?? "")
  )
  if (hasUntriedServer) {
    return pick.problems.length === 1
      ? "The main server isn’t working. Open this file to choose another."
      : "The main servers aren’t working. Open this file to choose another."
  }
  const codes = new Set(pick.problems.map(({ code }) => code))
  const [onlyCode] = codes.size === 1 ? codes : []
  return (
    FILE_PROBLEM_MESSAGES.get(onlyCode ?? "") ??
    "Every server for this file is down. Try again tomorrow."
  )
}
