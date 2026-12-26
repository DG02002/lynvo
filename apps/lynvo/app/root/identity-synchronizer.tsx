import { Result, Schema } from "effect"
import { createContext, use, useCallback, useEffect, useRef } from "react"
import type { ReactNode } from "react"

import { clearUserScopedStorage } from "~/context/remote-control/storage"
import { requestNoStoreSameOriginWithSessionIdentity } from "~/lib/api/client"

const identityStatusSchema = Schema.Union([
  Schema.Struct({ status: Schema.Literal("unauthenticated") }),
  Schema.Struct({ userId: Schema.String, sessionId: Schema.String }),
])

interface IdentitySynchronizerProps {
  user: { id: string; sessionId?: string } | null
  children: (ensureIdentityIsSafe: () => Promise<boolean>) => ReactNode
}

const SessionIdentityContext = createContext<() => Promise<boolean>>(
  async () => true
)

export const useEnsureSessionIdentity = () => use(SessionIdentityContext)

const useSessionValidation = (user: IdentitySynchronizerProps["user"]) => {
  const isReloading = useRef(false)
  const validationGeneration = useRef(0)
  const validationRequest = useRef<Promise<boolean> | null>(null)
  const validationRequired = useRef(false)
  const userId = user?.id
  const sessionId = user?.sessionId
  const ensureIdentityIsSafe = useCallback((): Promise<boolean> => {
    if (isReloading.current) {
      return Promise.resolve(false)
    }
    if (validationRequest.current) {
      return validationRequest.current
    }
    const generation = validationGeneration.current
    const identity = userId && sessionId ? { userId, sessionId } : undefined
    const request = requestNoStoreSameOriginWithSessionIdentity(
      "/api/auth/session/status",
      {
        identity,
      }
    )
      .then(async (response) => {
        if (
          response.status >= 500 ||
          generation !== validationGeneration.current
        ) {
          return true
        }
        const payload = Schema.decodeUnknownResult(identityStatusSchema)(
          await response.json().catch(() => null)
        )
        const matches =
          response.ok &&
          Result.isSuccess(payload) &&
          ((!userId &&
            "status" in payload.success &&
            payload.success.status === "unauthenticated") ||
            ("userId" in payload.success &&
              payload.success.userId === userId &&
              payload.success.sessionId === sessionId))
        if (matches) {
          return true
        }
        isReloading.current = true
        if (userId) {
          clearUserScopedStorage(localStorage, userId)
        }
        window.location.reload()
        return false
      })
      .catch(() => true)
      .finally(() => {
        if (validationRequest.current === request) {
          validationRequest.current = null
        }
      })
    validationRequest.current = request
    return request
  }, [sessionId, userId])

  const ensureFreshIdentity = useCallback(async () => {
    if (!validationRequired.current) {
      return true
    }
    const isValid = await ensureIdentityIsSafe()
    validationRequired.current = false
    return isValid
  }, [ensureIdentityIsSafe])

  useEffect(() => {
    validationGeneration.current += 1
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        validationRequired.current = true
        return
      }
      if (validationRequired.current) {
        void ensureIdentityIsSafe()
      }
    }
    const handleOnline = () => void ensureIdentityIsSafe()
    const handleFocus = () => void ensureIdentityIsSafe()
    window.addEventListener("online", handleOnline)
    window.addEventListener("focus", handleFocus)
    document.addEventListener("visibilitychange", handleVisibility)
    void ensureIdentityIsSafe()
    return () => {
      window.removeEventListener("online", handleOnline)
      window.removeEventListener("focus", handleFocus)
      document.removeEventListener("visibilitychange", handleVisibility)
    }
  }, [ensureIdentityIsSafe])

  return { ensureFreshIdentity, ensureIdentityIsSafe }
}

export const IdentitySynchronizer = ({
  user,
  children,
}: IdentitySynchronizerProps) => {
  const { ensureFreshIdentity, ensureIdentityIsSafe } =
    useSessionValidation(user)
  return (
    <SessionIdentityContext.Provider value={ensureFreshIdentity}>
      {/* The render prop consumes this only from event callbacks
          (onConnectionOpen); no ref is read during render. */}
      {children(ensureIdentityIsSafe)}
    </SessionIdentityContext.Provider>
  )
}
