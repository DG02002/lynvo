import { useState } from "react"
import type { ReactElement, ReactNode } from "react"

import { schedulePreload } from "~/lib/preload-intent"

import { LazyWhen } from "./lazy-when"
import type { LazyPart } from "./lazy-when"

interface LazyMenuTriggerProps {
  readonly "aria-haspopup": "menu"
  readonly "aria-expanded": boolean
  readonly onClick: () => void
  readonly onFocus: () => void
  readonly onPointerEnter: () => void
}

interface LazyMenuProps {
  readonly isOpen?: boolean
  readonly onOpen?: () => void
  readonly part: LazyPart
  readonly renderTrigger: (props: LazyMenuTriggerProps) => ReactElement
  readonly children: ReactNode
}

export const LazyMenu = ({
  isOpen = false,
  onOpen,
  part,
  renderTrigger,
  children,
}: LazyMenuProps) => {
  const [isActivated, setIsActivated] = useState(false)
  const startLoading = () => schedulePreload(() => void part.preload?.())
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
  return (
    <LazyWhen part={part} isNeeded={isActivated || isOpen} fallback={trigger}>
      {children}
    </LazyWhen>
  )
}
