import { OPERATION_ID_HEADER } from "@dg02002/lynvo-plugin-server-protocol"
import {
  enrichEvent,
  withWideEvent,
} from "@dg02002/lynvo-plugin-server-protocol/wide-event"
import type { MiddlewareHandler } from "hono"

export interface PluginServerRequestLoggingEnvironment {
  readonly Bindings: Env
}

export const safeCorrelationId = (value: string | undefined) =>
  value && /^[a-zA-Z0-9._:-]{1,128}$/.test(value) ? value : undefined

export const pluginServerRequestLogging =
  (
    sampleRate = 0.1
  ): MiddlewareHandler<PluginServerRequestLoggingEnvironment> =>
  async (context, next) => {
    const requestId =
      safeCorrelationId(context.req.header("x-request-id")) ??
      crypto.randomUUID()
    const { env } = context
    return withWideEvent(
      {
        event: "http.request",
        requestId,
        service: "lynvo-plugin-server",
        route: context.req.path,
        versionId: env.CF_VERSION_METADATA?.id,
        versionTag: env.CF_VERSION_METADATA?.tag,
      },
      { sampleRate: env.ENVIRONMENT === "development" ? 1 : sampleRate },
      async () => {
        enrichEvent({
          operationId: safeCorrelationId(
            context.req.header(OPERATION_ID_HEADER)
          ),
          operation: context.req.path.slice(1),
          environment: env.ENVIRONMENT,
          serviceVersion: env.SERVICE_VERSION,
          commitHash: env.COMMIT_HASH,
        })
        await next()
        context.header("x-request-id", requestId)
        const { status } = context.res
        enrichEvent({
          outcome: status >= 400 ? "failure" : "success",
          retryable: status === 429 || status >= 500,
          failureStage: status >= 400 ? "response" : undefined,
        })
        return context.res
      }
    )
  }
