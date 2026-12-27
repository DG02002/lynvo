import { useRef } from "react"

import { notifyClipboardWrite } from "~/lib/clipboard-events"
import { showErrorToast, showLinkCopiedToast } from "~/lib/toast-notifications"

export const useCopyLink = (copy: () => Promise<void> | void) => {
  const isCopying = useRef(false)
  return async (): Promise<void> => {
    if (isCopying.current) {
      return
    }
    isCopying.current = true
    try {
      await copy()
      notifyClipboardWrite()
      showLinkCopiedToast()
    } catch (error) {
      showErrorToast({
        title: "Couldn’t copy the link",
        description: error instanceof Error ? error.message : undefined,
      })
    } finally {
      isCopying.current = false
    }
  }
}
