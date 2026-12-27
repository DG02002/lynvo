import { useSyncExternalStore } from "react"

import { getCookieValueFromHeader, SIGNED_IN_COOKIE_NAME } from "./auth-cookie"

export const hasSignedInHint = (): boolean =>
  globalThis.document !== undefined &&
  getCookieValueFromHeader(document.cookie, SIGNED_IN_COOKIE_NAME) === "1"

const subscribeToPageFocus = (onChange: () => void) => {
  window.addEventListener("focus", onChange)
  return () => window.removeEventListener("focus", onChange)
}

export const useSignedInHint = (): boolean =>
  useSyncExternalStore(subscribeToPageFocus, hasSignedInHint, () => false)
