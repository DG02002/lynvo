import {
  numeric,
  optional,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { SavedLinkListResponseSchema } from "~shared/api-contracts"
import type {
  SavedLinkListResponse,
  DeleteSavedLinksByIdsResponse,
} from "~shared/api-contracts"

import { client, requestSameOrigin } from "~/lib/api/client"
import type { RequestOptions } from "~/lib/api/client"
import { DATA_VERSION_RESPONSE_HEADER } from "~/lib/constants"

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

export type SavedLinkResponseBody =
  | Pick<SavedLinkListResponse, "links">
  | CreateOrUpdateSavedLinkResponse
  | SavedLinkMutationResponse
  | DeleteSavedLinksByIdsResponse

const failureBodySchema = struct({
  failure: struct({
    kind: text,
    message: optional(text),
    usedBytes: optional(numeric),
    sizeBytes: optional(numeric),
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
    case "link-too-large":
      if (failure.sizeBytes !== undefined && failure.limitBytes !== undefined) {
        return new SavedLinkCommandError({
          failure: {
            kind: "link-too-large",
            sizeBytes: failure.sizeBytes,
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

export interface ApplyMetadataOperationInput {
  readonly operationId: string
  readonly id: string
  readonly operation:
    | {
        readonly kind: "markOpened"
        readonly linkUrl: string
      }
    | {
        readonly kind: "cacheMirrors"
        readonly lazyItemUrl: string
        readonly mirrorsJson: string
      }
    | {
        readonly kind: "removeExtractedLink"
        readonly linkKey: string
        readonly linkUrl: string
      }
    | {
        readonly kind: "replaceExtraction"
        readonly expectedExtractionJson: string
        readonly extractedLinksJson: string
        readonly debugLogEntryJson?: string
        readonly selectionFinalized?: boolean
      }
    | {
        readonly kind: "appendDebugLog"
        readonly debugLogEntryJson: string
      }
    | {
        readonly kind: "setArtwork"
        readonly providerId: number
        readonly title: string
        readonly year?: number
        readonly mediaKind?: "movie" | "tv"
      }
}

export type SavedLinkApiMetadataOperation =
  ApplyMetadataOperationInput["operation"]

export const linksDataApi = {
  listSavedLinks: async (): Promise<SavedLinkListResponse> => {
    const httpResponse = await sendDataRequest("/api/data/links")
    const body = SavedLinkListResponseSchema.parse(await httpResponse.json())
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
  applyMetadataOperation: (
    input: ApplyMetadataOperationInput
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
        operationId: crypto.randomUUID(),
        ids: [...input.ids],
      },
    }),
}
