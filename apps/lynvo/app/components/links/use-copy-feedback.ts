import { showErrorToast } from "~/lib/toast-notifications"
import { useDoneFeedback } from "~/lib/use-done-feedback"

export const useCopyFeedback = (
  copy: () => Promise<void>,
  onFeedbackEnd?: () => void
) => {
  const { status, run } = useDoneFeedback(async () => {
    try {
      await copy()
      return true
    } catch (error) {
      showErrorToast({
        title: "Couldn’t copy the link",
        description: error instanceof Error ? error.message : undefined,
      })
      return false
    }
  }, onFeedbackEnd)
  return { isCopied: status === "done", copyLink: run }
}
