import type { toast } from "~/components/ui/toast"
import { whenToasterReady } from "~/lib/toaster"

type ToastInput = Parameters<typeof toast.add>[0]

interface ToastNotificationInput {
  readonly title: string
  readonly description?: string
}

export const showToast = async (input: ToastInput): Promise<void> => {
  const [module] = await Promise.all([
    import("~/components/ui/toast"),
    whenToasterReady(),
  ])
  module.toast.add(input)
}

export const showSuccessToast = (input: ToastNotificationInput): void =>
  void showToast({ type: "success", ...input })

export const showErrorToast = (input: ToastNotificationInput): void =>
  void showToast({ type: "error", priority: "high", ...input })

export const showWarningToast = (input: ToastNotificationInput): void =>
  void showToast({ type: "warning", ...input })

export const showInfoToast = (input: ToastNotificationInput): void =>
  void showToast({ type: "info", ...input })

export const showLinkCopiedToast = (): void =>
  showSuccessToast({ title: "Link copied" })
