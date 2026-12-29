import {
  numeric,
  optional,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import {
  linkFilesResponseSchema,
  SavedLinkListResponseSchema,
} from "~shared/api-contracts"
import type {
  DeleteSavedLinksByIdsResponse,
  LinkFiles,
  SavedLinkListResponse,
} from "~shared/api-contracts"
import { linkDebugLogSchema } from "~shared/link-debug-log"
import type { LinkDebugLogEntry } from "~shared/link-debug-log"
import type { LinkOperation } from "~shared/link-operations"

import { client, requestSameOrigin } from "~/lib/api/client"
import type { RequestOptions } from "~/lib/api/client"
import { DATA_VERSION_RESPONSE_HEADER } from "~/lib/constants"
import { createUuid } from "~/lib/create-uuid"
import { takeEarlyResponse } from "~/lib/early-responses"

import { SavedLinkCommandError } from "../saved-link-command-failure"

declare global {
  interface CreateOrUpdateSavedLinkResponse {
    id: string | null
    replayed: boolean
    dataVersion: number
  }

  interface SavedLinkMutationResponse {
    success: boolean
    replayed: boolean
    dataVersion: number
  }
}

const failureBodySchema = struct({
  failure: struct({
    kind: text,
    message: optional(text),
    usedBytes: optional(numeric),
    limitBytes: optional(numeric),
    reference: optional(text),
  }),
})

const toCommandError = async (
  httpResponse: globalThis.Response
): Promise<SavedLinkCommandError> => {
  const parsed = failureBodySchema.decode(
    await httpResponse.json().catch(() => null)
  )
  if (!parsed.ok) {
    return new SavedLinkCommandError({
      failure: {
        kind: "temporarily-unavailable",
        reference: `http-${httpResponse.status}`,
      },
    })
  }
  const { failure } = parsed.success
  switch (failure.kind) {
    case "storage-limit":
      if (failure.usedBytes !== undefined && failure.limitBytes !== undefined) {
        return new SavedLinkCommandError({
          failure: {
            kind: "storage-limit",
            usedBytes: failure.usedBytes,
            limitBytes: failure.limitBytes,
          },
        })
      }
      break
    case "session-expired":
    case "session-changed":
      return new SavedLinkCommandError({ failure: { kind: failure.kind } })
    case "validation":
      return new SavedLinkCommandError({
        failure: { kind: "validation", message: failure.message ?? "" },
      })
    default:
      break
  }
  return new SavedLinkCommandError({
    failure: {
      kind: "temporarily-unavailable",
      reference: failure.reference ?? `http-${httpResponse.status}`,
    },
  })
}

const DATA_API_TIMEOUT_MS = 15_000

const sendDataRequest = async <Payload = undefined>(
  path: string,
  options: RequestOptions<Payload> = {}
): Promise<globalThis.Response> => {
  let httpResponse: globalThis.Response
  try {
    httpResponse = await requestSameOrigin(path, {
      ...options,
      headers: { Accept: "application/json", ...options.headers },
      includeSessionIdentityHeaders: false,
      timeoutMs: DATA_API_TIMEOUT_MS,
    })
  } catch (error) {
    throw new SavedLinkCommandError({
      failure: {
        kind: "temporarily-unavailable",
        reference: error instanceof Error ? error.name : "network",
      },
    })
  }
  if (!httpResponse.ok) {
    throw await toCommandError(httpResponse)
  }
  return httpResponse
}

const requestDataJson = async <ResponseBody, Payload = undefined>(
  path: string,
  options?: RequestOptions<Payload>
): Promise<ResponseBody> => {
  const httpResponse = await sendDataRequest(path, options)
  return await httpResponse.json()
}

export interface CreateOrUpdateSavedLinkInput {
  readonly operationId: string
  readonly url: string
  readonly title?: string | undefined
  readonly meta: string
  readonly extractionState?: "queued"
}

export interface ApplyLinkOperationInput {
  readonly operationId: string
  readonly id: string
  readonly operation: LinkOperation
}

export const linksDataApi = {
  listSavedLinks: async (): Promise<SavedLinkListResponse> => {
    const httpResponse =
      (await takeEarlyResponse("links")) ??
      (await sendDataRequest("/api/data/links"))
    const data =
      window.lynvoEarlyLibrary?.get(httpResponse) ?? httpResponse.json()
    const body = SavedLinkListResponseSchema.parse(await data)
    return {
      links: body.links,
      dataVersion: Number(
        httpResponse.headers.get(DATA_VERSION_RESPONSE_HEADER) ?? "0"
      ),
    }
  },
  createOrUpdate: (
    input: CreateOrUpdateSavedLinkInput
  ): Promise<CreateOrUpdateSavedLinkResponse> =>
    requestDataJson("/api/data/links/create-or-update", {
      method: "POST",
      payload: input,
    }),
  listFiles: async (
    ids: ReadonlyArray<string>
  ): Promise<ReadonlyArray<LinkFiles>> => {
    const query = new URLSearchParams({ ids: ids.join(",") })
    const body = await requestDataJson(`/api/data/links/files?${query}`)
    return linkFilesResponseSchema.parse(body).files
  },
  readDebugLog: async (
    id: string
  ): Promise<ReadonlyArray<LinkDebugLogEntry>> => {
    const body = await requestDataJson(
      `/api/data/links/${encodeURIComponent(id)}/debug-log`
    )
    return linkDebugLogSchema.parse(body).entries
  },
  applyOperation: (
    input: ApplyLinkOperationInput
  ): Promise<SavedLinkMutationResponse> =>
    requestDataJson("/api/data/links/apply-metadata-operation", {
      method: "POST",
      payload: input,
    }),
  deleteByIds: (input: {
    readonly ids: ReadonlyArray<string>
  }): Promise<DeleteSavedLinksByIdsResponse> =>
    client.savedLinks.deleteMany({
      timeoutMs: DATA_API_TIMEOUT_MS,
      payload: {
        operationId: createUuid(),
        ids: [...input.ids],
      },
    }),
}
