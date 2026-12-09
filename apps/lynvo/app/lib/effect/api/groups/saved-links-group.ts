import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import {
  DeleteSavedLinksByIdsPayloadSchema,
  DeleteSavedLinksByIdsResponseSchema,
} from "~shared/api-contracts"

import {
  BackendApiError,
  CsrfApiError,
  UnauthorizedApiError,
} from "../../errors"
import { WebAuth, CsrfMiddleware } from "../middleware"
import { withDataVersionResponseSchema } from "../versioned-response"

const DeleteSavedLinksByIdsResponseWithHeadersSchema =
  withDataVersionResponseSchema(DeleteSavedLinksByIdsResponseSchema)

export class SavedLinksGroup extends HttpApiGroup.make("savedLinks")
  .add(
    HttpApiEndpoint.post("deleteMany", "/links/delete-many", {
      payload: DeleteSavedLinksByIdsPayloadSchema,
      success: DeleteSavedLinksByIdsResponseWithHeadersSchema,
      error: [UnauthorizedApiError, CsrfApiError, BackendApiError],
    })
  )
  .middleware(WebAuth)
  .middleware(CsrfMiddleware)
  .prefix("/api/data") {}
