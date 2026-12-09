import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"

import { deleteSavedLinksByIds } from "../../../../../workers/d1/links"
import { BackendError } from "../../errors"
import {
  ACCOUNT_DATA_UNAVAILABLE_MESSAGE,
  requireDatabaseEffect,
} from "../../require-database"
import { CloudflareEnv } from "../../services/cloudflare-env"
import { RequestEventService } from "../../services/request-event-service"
import { Api } from "../api"
import { CurrentUser } from "../middleware"
import { withDataVersionHeaders } from "../versioned-response"

export const SavedLinksHandlers = HttpApiBuilder.group(
  Api,
  "savedLinks",
  (handlers) =>
    handlers.handle("deleteMany", ({ payload }) =>
      Effect.gen(function* () {
        const environment = yield* CloudflareEnv
        const user = yield* CurrentUser
        const requestEvent = yield* RequestEventService
        const database = yield* requireDatabaseEffect(
          environment,
          ACCOUNT_DATA_UNAVAILABLE_MESSAGE
        )
        requestEvent.add({
          operation: "data_links_delete_many",
          user_id: user.id,
        })
        const result = yield* Effect.tryPromise({
          try: () =>
            deleteSavedLinksByIds(database, user.id, {
              operationId: payload.operationId,
              ids: payload.ids,
              now: Date.now(),
              realtime: environment.USER_REALTIME_ROOM,
            }),
          catch: (cause) =>
            new BackendError({
              message: "Saved links could not be deleted",
              cause,
            }),
        })
        return withDataVersionHeaders(result)
      })
    )
)
