import { Toast as ToastPrimitive } from "@base-ui/react/toast"
import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  InformationCircleIcon,
  MultiplicationSignCircleIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useEffect } from "react"
import type { ReactNode } from "react"

import {
  ToastAction,
  ToastClose,
  ToastContent,
  ToastDescription,
  ToastPortal,
  ToastProvider,
  ToastTitle,
  ToastViewport,
  toast,
  useToastManager,
} from "~/components/ui/toast"
import { TOAST_AUTO_DISMISS_TIMEOUT_MS } from "~/lib/constants"
import { announceToaster } from "~/lib/toaster"
import { cn } from "~/lib/utils"

const CenteredToast = ({ className, ...props }: ToastPrimitive.Root.Props) => {
  return (
    // Exiting toasts stay mounted after newer ones arrive, so DOM order cannot
    // stack them; the frontmost toast needs the highest z-index.
    <ToastPrimitive.Root
      data-slot="toast"
      className={cn(
        "group/toast pointer-events-auto absolute inset-x-0 top-0 z-[calc(1000-var(--toast-index))] w-full origin-top rounded-2xl border bg-popover text-popover-foreground shadow-lg will-change-transform outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
        "[--gap:0.75rem] [--height:var(--toast-frontmost-height,var(--toast-height))] [--offset-y:calc(var(--toast-offset-y)+calc(var(--toast-index)*var(--gap))+var(--toast-swipe-movement-y))] [--peek:0.75rem] [--scale:calc(max(0,1-(var(--toast-index)*0.1)))] [--shrink:calc(1-var(--scale))]",
        "h-(--height) [transform:translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)+(var(--toast-index)*var(--peek))+(var(--shrink)*var(--height))))_scale(var(--scale))] transition-toast-stack",
        "after:absolute after:bottom-full after:left-0 after:h-[calc(var(--gap)+1px)] after:w-full after:content-['']",
        "data-expanded:h-(--toast-height) data-expanded:[transform:translateX(var(--toast-swipe-movement-x))_translateY(var(--offset-y))]",
        "data-limited:opacity-0 data-starting-style:[transform:translateY(-150%)]",
        "[&[data-ending-style]:not([data-limited]):not([data-swipe-direction])]:[transform:translateY(-150%)]",
        "data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--toast-swipe-movement-y)+150%))]",
        "data-ending-style:data-[swipe-direction=left]:[transform:translateX(calc(var(--toast-swipe-movement-x)-150%))_translateY(var(--offset-y))]",
        "data-ending-style:data-[swipe-direction=right]:[transform:translateX(calc(var(--toast-swipe-movement-x)+150%))_translateY(var(--offset-y))]",
        "data-ending-style:data-[swipe-direction=up]:[transform:translateY(calc(var(--toast-swipe-movement-y)-150%))]",
        "data-expanded:data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--toast-swipe-movement-y)+150%))]",
        "data-expanded:data-ending-style:data-[swipe-direction=left]:[transform:translateX(calc(var(--toast-swipe-movement-x)-150%))_translateY(var(--offset-y))]",
        "data-expanded:data-ending-style:data-[swipe-direction=right]:[transform:translateX(calc(var(--toast-swipe-movement-x)+150%))_translateY(var(--offset-y))]",
        "data-expanded:data-ending-style:data-[swipe-direction=up]:[transform:translateY(calc(var(--toast-swipe-movement-y)-150%))]",
        className
      )}
      {...props}
    />
  )
}

const renderToastIcon = (type: string | undefined): ReactNode => {
  if (type === "success") {
    return (
      <HugeiconsIcon
        icon={CheckmarkCircle02Icon}
        strokeWidth={2}
        aria-hidden="true"
      />
    )
  }

  if (type === "info") {
    return (
      <HugeiconsIcon
        icon={InformationCircleIcon}
        strokeWidth={2}
        aria-hidden="true"
      />
    )
  }

  if (type === "warning") {
    return (
      <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden="true" />
    )
  }

  if (type === "error") {
    return (
      <HugeiconsIcon
        icon={MultiplicationSignCircleIcon}
        strokeWidth={2}
        className="text-destructive"
        aria-hidden="true"
      />
    )
  }

  return null
}

const ToastTypeIcon = ({ type }: { type: string | undefined }) => {
  const icon = renderToastIcon(type)

  if (!icon) {
    return null
  }

  return (
    <span
      data-slot="toast-icon"
      className="shrink-0 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4"
    >
      {icon}
    </span>
  )
}

const CenteredToastList = () => {
  const { toasts } = useToastManager()

  return toasts.map((toastItem) => (
    <CenteredToast key={toastItem.id} toast={toastItem}>
      <ToastContent>
        <ToastTypeIcon type={toastItem.type} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <ToastTitle />
          <ToastDescription />
        </div>
        <ToastAction />
        <ToastClose />
      </ToastContent>
    </CenteredToast>
  ))
}

export const AppToaster = ({ ...props }: ToastPrimitive.Provider.Props) => {
  useEffect(announceToaster, [])

  return (
    <ToastProvider
      toastManager={toast}
      timeout={TOAST_AUTO_DISMISS_TIMEOUT_MS}
      {...props}
    >
      <ToastPortal>
        <ToastViewport className="top-4 bottom-auto sm:left-4 sm:right-4 sm:mx-auto">
          <CenteredToastList />
        </ToastViewport>
      </ToastPortal>
    </ToastProvider>
  )
}
