/** Read a fetch target's URL without stringifying a Request. */
export const requestUrl = (request: RequestInfo | URL): string =>
  typeof request !== "string" && "url" in request
    ? request.url
    : String(request)

/** Parse a JSON string body from a stubbed same-origin fetch. */
export const readJsonInitBody = (init: RequestInit | undefined) => {
  const body = init?.body
  if (typeof body !== "string") {
    throw new Error("Expected a JSON string fetch body")
  }
  const parsed: unknown = JSON.parse(body)
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Expected a JSON object")
  }
  return parsed
}
