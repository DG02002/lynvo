import { Suspense, useState } from "react"
import type { ReactNode } from "react"

export const LazyWhen = ({
  isNeeded,
  children,
}: {
  readonly isNeeded: boolean
  readonly children: ReactNode
}) => {
  const [wasNeeded, setWasNeeded] = useState(isNeeded)
  if (isNeeded && !wasNeeded) {
    setWasNeeded(true)
  }
  return isNeeded || wasNeeded ? <Suspense>{children}</Suspense> : null
}
