import { expect, it } from "vitest"

import { createSourceError, readSourceError } from "../src/index.js"

it.each([
  [404, "", "SOURCE_NOT_FOUND"],
  [410, "", "SOURCE_NOT_FOUND"],
  [401, "", "SOURCE_DENIED"],
  [403, "Forbidden", "SOURCE_DENIED"],
  [403, '{"reason":"downloadQuotaExceeded"}', "SOURCE_QUOTA_EXCEEDED"],
  [
    403,
    "Too many users have viewed or downloaded this file recently.",
    "SOURCE_QUOTA_EXCEEDED",
  ],
  [429, "", "SOURCE_UNAVAILABLE"],
  [500, "The download quota has been exceeded", "SOURCE_QUOTA_EXCEEDED"],
  [503, "", "SOURCE_UNAVAILABLE"],
  [400, "", undefined],
  [200, "quota exceeded", undefined],
])("names the reason for HTTP %s (%s)", (status, body, code) => {
  expect(createSourceError(status, body)?.code).toBe(code)
})

it("reads only the start of an error page", async () => {
  const chunk = new TextEncoder().encode("x".repeat(8192))
  let sent = 0
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      sent += 1
      controller.enqueue(chunk)
    },
  })
  const error = await readSourceError(new Response(stream, { status: 404 }))
  expect(error?.code).toBe("SOURCE_NOT_FOUND")
  expect(sent).toBeLessThan(5)
})

it("leaves a good answer unread", async () => {
  const response = new Response("media")
  expect(await readSourceError(response)).toBeUndefined()
  expect(response.bodyUsed).toBe(false)
})
