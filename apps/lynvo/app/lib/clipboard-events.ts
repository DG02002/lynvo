import { showErrorToast, showLinkCopiedToast } from "~/lib/toast-notifications"

export const CLIPBOARD_WRITE_EVENT = "lynvo:clipboard-write"

export const notifyClipboardWrite = () => {
  window.dispatchEvent(new Event(CLIPBOARD_WRITE_EVENT))
}

export const copyLinkWithFeedback = async (url: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(url)
    notifyClipboardWrite()
    showLinkCopiedToast()
  } catch {
    showErrorToast({ title: "Couldn’t copy the link" })
  }
}
