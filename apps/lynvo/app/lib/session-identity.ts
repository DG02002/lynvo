import { getSessionUser } from "./session-store"

export interface SessionIdentity {
  readonly userId: string
  readonly sessionId: string
}

export const bindSessionIdentityToUrl = (
  url: URL,
  identity: SessionIdentity | undefined = getSessionUser()
) => {
  if (identity) {
    url.searchParams.set("expectedUserId", identity.userId)
    url.searchParams.set("expectedSessionId", identity.sessionId)
  }
  return url
}

export const sessionIdentityHeaders = (
  identity: SessionIdentity | undefined = getSessionUser()
): Record<string, string> =>
  identity
    ? {
        "X-Lynvo-Expected-User-Id": identity.userId,
        "X-Lynvo-Expected-Session-Id": identity.sessionId,
      }
    : {}
