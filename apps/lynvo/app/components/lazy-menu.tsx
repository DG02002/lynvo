import { Suspense, useState } from "react"
import type { ReactElement, ReactNode } from "react"

export interface LazyMenuTriggerProps {
  readonly "aria-haspopup": "menu"
  readonly "aria-expanded": boolean
  readonly onClick: () => void
  readonly onFocus: () => void
  readonly onPointerEnter: () => void
}

interface LazyMenuProps {
  readonly isOpen?: boolean
  readonly onOpen?: () => void
  readonly preload: () => Promise<object>
  readonly renderTrigger: (props: LazyMenuTriggerProps) => ReactElement
  readonly children: ReactNode
}

export const LazyMenu = ({
  isOpen = false,
  onOpen,
  preload,
  renderTrigger,
  children,
}: LazyMenuProps) => {
  const [isActivated, setIsActivated] = useState(false)
  const startLoading = () => void preload().catch(() => undefined)
  const trigger = renderTrigger({
    "aria-haspopup": "menu",
    "aria-expanded": false,
    onFocus: startLoading,
    onPointerEnter: startLoading,
    onClick: () => {
      setIsActivated(true)
      onOpen?.()
    },
  })
  return isActivated || isOpen ? (
    <Suspense fallback={trigger}>{children}</Suspense>
  ) : (
    trigger
  )
}
