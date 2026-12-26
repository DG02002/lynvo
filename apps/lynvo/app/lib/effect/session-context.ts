import { Effect, Schema } from "effect"

import { getD1Database } from "../../../workers/d1/db"
import { resolveSessionContext } from "../../../workers/d1/sessions"
import type { ResolvedSessionContext } from "../../../workers/d1/sessions"

const isWebRequest = Schema.is(Schema.instanceOf(Request))
export const webRequestFromSource = <Source>(source: Source) =>
  isWebRequest(source)
    ? Effect.succeed(source)
    : Effect.die(new Error("HTTP server request source is not a Web Request"))

export const resolveOptionalSession = (
  webRequest: Request,
  environment: Cloudflare.Env
): Effect.Effect<ResolvedSessionContext | null> => {
  const database = getD1Database(environment)
  return database
    ? Effect.promise(() =>
        resolveSessionContext({
          request: webRequest,
          database,
          now: Date.now(),
          environment,
        })
      )
    : Effect.succeed(null)
}
