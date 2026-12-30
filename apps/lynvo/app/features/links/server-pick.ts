import {
  MAX_SERVERS_TO_PICK_FROM,
  serverPickResponseSchema,
} from "~shared/server-pick"
import { describeServerProblem } from "~shared/server-problems"

import { requestJson } from "~/lib/api/client"
import { getUserFacingErrorMessage } from "~/lib/user-facing-error"

import type { ServerFailure } from "./link-failures"
import { isPlayableLinkFresh } from "./link-playback-metadata"
import {
  getMediaNodeInteractionState,
  getMediaNodeTarget,
} from "./media-node-interaction"
import type { ExtractedLink } from "./types"

const PICK_TIMEOUT_MS = 65_000
const WORKING_SERVER_MEMORY_MS = 10 * 60 * 1000
const REMEMBERED_SERVERS_LIMIT = 200

type ServerLink = ExtractedLink & { readonly url: string }

type ServerPick =
  | { readonly kind: "picked"; readonly server: ExtractedLink }
  | { readonly kind: "none"; readonly failures: ReadonlyArray<ServerFailure> }
  | { readonly kind: "unchecked"; readonly message: string }

const isPlayableHttpLink = (link: ExtractedLink): link is ServerLink =>
  getMediaNodeInteractionState(link).kind === "playable" &&
  link.url !== undefined &&
  /^https?:\/\//i.test(link.url)

export const getServersToTry = (
  links: ReadonlyArray<ExtractedLink>
): Array<ServerLink> =>
  links
    .filter(isPlayableHttpLink)
    .filter((link) => isPlayableLinkFresh(link))
    .toSorted(
      (first, second) =>
        (first.autoPick ?? Number.MAX_SAFE_INTEGER) -
        (second.autoPick ?? Number.MAX_SAFE_INTEGER)
    )
    .slice(0, MAX_SERVERS_TO_PICK_FROM)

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

const FILE_SIZE_SUFFIX = /\s*[([]\s*\d+(?:\.\d+)?\s*[KMGT]i?B\s*[)\]]\s*$/i

export const getServerName = ({ label }: ExtractedLink): string =>
  label
    .replace(/^(?:play|download)\s+from\s+/i, "")
    .replace(FILE_SIZE_SUFFIX, "")
    .trim() || label

export const toServerFailure = (
  server: ExtractedLink,
  reason: string
): ServerFailure => ({
  target: getMediaNodeTarget(server),
  name: getServerName(server),
  reason,
})

export const describeServerFailures = (
  failures: ReadonlyArray<ServerFailure>
): string => failures.map(({ name, reason }) => `${name} ${reason}`).join("\n")

export const pickServer = async (
  servers: ReadonlyArray<ServerLink>
): Promise<ServerPick> => {
  const remembered = getRememberedServer(servers)
  if (remembered) {
    return { kind: "picked", server: remembered }
  }
  if (servers.length === 0) {
    return { kind: "none", failures: [] }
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
    const failures = problems.flatMap((problem) => {
      const server = servers.find(({ url }) => url === problem.url)
      return server
        ? [toServerFailure(server, describeServerProblem(problem.code))]
        : []
    })
    const link = servers.find(({ url }) => url === picked?.url)
    if (!picked || !link) {
      return { kind: "none", failures }
    }
    const server = { ...link, rangeRequest: picked.rangeRequest }
    rememberServer(getServersKey(servers), server)
    return { kind: "picked", server }
  } catch (error) {
    console.error("Failed to check the servers", error)
    return {
      kind: "unchecked",
      message: getUserFacingErrorMessage(
        error,
        "The servers couldn’t be checked. Check your connection, then try again."
      ),
    }
  }
}
