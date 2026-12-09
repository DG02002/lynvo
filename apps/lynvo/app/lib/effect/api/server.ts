import { Effect, Layer, Option } from "effect"
import * as FileSystem from "effect/FileSystem"
import { HttpRouter, HttpServerRequest } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import * as Etag from "effect/http/Etag"
import * as HttpPlatform from "effect/http/HttpPlatform"
import * as Path from "effect/Path"

import { resolveSessionContext } from "../../../../workers/d1/sessions"
import { validateCSRF } from "../../csrf"
import { UnauthorizedError, CsrfError } from "../errors"
import { requireDatabaseEffect } from "../require-database"
import { CloudflareEnv } from "../services/cloudflare-env"
import { webRequestFromSource } from "../session-context"
import { Api } from "./api"
import { ExtractionHandlers } from "./handlers/extraction-handlers"
import { PluginDomainsHandlers } from "./handlers/plugin-domains-handlers"
import { PluginServersHandlers } from "./handlers/plugin-servers-handlers"
import { ProxyHandlers } from "./handlers/proxy-handlers"
import { RemoteHandlers } from "./handlers/remote-handlers"
import { SavedLinksHandlers } from "./handlers/saved-links-handlers"
import { SettingsHandlers } from "./handlers/settings-handlers"
import { WebAuth, CsrfMiddleware, CurrentUser } from "./middleware"

const WebAuthLive = Layer.succeed(
  WebAuth,
  WebAuth.of((httpEffect) =>
    Effect.gen(function* () {
      const environmentOption = yield* Effect.serviceOption(CloudflareEnv)
      const environment = Option.getOrThrow(environmentOption)
      const request = yield* HttpServerRequest.HttpServerRequest
      const webRequest = yield* webRequestFromSource(request.source)
      const database = yield* requireDatabaseEffect(
        environment,
        "Authentication is temporarily unavailable"
      )
      const session = yield* Effect.promise(() =>
        resolveSessionContext({
          request: webRequest,
          database,
          now: Date.now(),
          environment,
        })
      )

      if (!session) {
        return yield* new UnauthorizedError({ message: "Unauthorized" })
      }
      const expectedUserId = request.headers["x-lynvo-expected-user-id"]
      const expectedSessionId = request.headers["x-lynvo-expected-session-id"]
      if (
        expectedUserId !== session.userId ||
        expectedSessionId !== session.sessionId
      ) {
        return yield* new UnauthorizedError({
          message: "Session identity changed",
        })
      }

      const response = yield* Effect.provideService(httpEffect, CurrentUser, {
        id: session.userId,
        email: session.email,
        sid: session.sessionId,
      })

      return response
    })
  )
)

const CsrfLive = Layer.succeed(
  CsrfMiddleware,
  CsrfMiddleware.of((httpEffect) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest
      const { method } = request

      if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
        const url = request.url.startsWith("http")
          ? request.url
          : `https://localhost${request.url}`
        const webRequest = new Request(url, {
          method,
          headers: request.headers,
        })

        const isValid = yield* Effect.tryPromise({
          try: () => validateCSRF(webRequest),
          catch: (cause) =>
            new CsrfError({ message: "CSRF validation failed", cause }),
        })
        if (!isValid) {
          return yield* new CsrfError({ message: "Invalid CSRF token" })
        }
      }

      return yield* httpEffect
    })
  )
)

const MiddlewaresLive = Layer.mergeAll(WebAuthLive, CsrfLive)

const HandlersLive = Layer.mergeAll(
  PluginServersHandlers,
  ProxyHandlers,
  PluginDomainsHandlers,
  ExtractionHandlers,
  RemoteHandlers,
  SavedLinksHandlers,
  SettingsHandlers
)

const ApiRoutes = HttpApiBuilder.layer(Api).pipe(
  Layer.provide(HandlersLive),
  Layer.provide(MiddlewaresLive)
)

const PlatformLive = Layer.mergeAll(
  Path.layer,
  Etag.layer,
  HttpPlatform.layer
).pipe(Layer.provideMerge(FileSystem.layerNoop({})))

const RouterLive = ApiRoutes.pipe(
  Layer.provideMerge(HttpRouter.layer),
  Layer.provide(PlatformLive)
)

export const { handler } = HttpRouter.toWebHandler(RouterLive)
