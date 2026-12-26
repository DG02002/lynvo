export const SIGNED_IN_COOKIE_NAME = "lynvo_signed_in"

export const getCookieValueFromHeader = (
  cookieHeader: string | null,
  cookieName: string
): string | undefined => {
  for (const cookie of (cookieHeader ?? "").split(";")) {
    const separatorIndex = cookie.indexOf("=")
    if (separatorIndex < 0) {
      continue
    }
    const name = cookie.slice(0, separatorIndex).trim()
    if (name === cookieName) {
      try {
        return decodeURIComponent(cookie.slice(separatorIndex + 1))
      } catch {
        return undefined
      }
    }
  }
  return undefined
}

export const getCookieValue = (
  request: Request,
  cookieName: string
): string | undefined =>
  getCookieValueFromHeader(request.headers.get("Cookie"), cookieName)

const UNSAFE_RETURN_TO = /^\/[/\\]|\p{Cc}/u

export const normalizeReturnTo = (value: string | undefined): string =>
  value?.startsWith("/") && !UNSAFE_RETURN_TO.test(value) ? value : "/"
