import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test"

import app from "../../workers/app"

export async function dispatchRequest(request: Request, env: Env) {
  const ctx = createExecutionContext()
  const response = await app.fetch(request, env, ctx)
  await waitOnExecutionContext(ctx)
  return response
}
