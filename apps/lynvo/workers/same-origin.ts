export const isSameOriginRequest = (request: Request): boolean => {
  if (request.headers.get("Sec-Fetch-Site") === "cross-site") {
    return false
  }
  const origin = request.headers.get("Origin")
  return origin === null || origin === new URL(request.url).origin
}
