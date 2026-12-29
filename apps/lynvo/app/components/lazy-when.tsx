import type { AsyncRouteComponent } from "@tanstack/react-router"
import { Suspense, useEffect, useState } from "react"
import type { ReactNode } from "react"

import { prefersLessData } from "~/lib/prefers-less-data"
import { enqueuePreload } from "~/lib/preload-intent"

export type LazyPart = Pick<AsyncRouteComponent<never>, "preload">

interface LazyWhenProps {
  readonly part: LazyPart
  readonly isNeeded: boolean
  readonly loadsWhenIdle?: boolean
  readonly fallback?: ReactNode
  readonly children: ReactNode
}

const loadedWhenIdle = new Set<LazyPart>()

const loadWhenIdle = (part: LazyPart): void => {
  if (loadedWhenIdle.has(part) || prefersLessData()) {
    return
  }
  loadedWhenIdle.add(part)
  enqueuePreload(() => void part.preload?.())
}

export const LazyWhen = ({
  part,
  isNeeded,
  loadsWhenIdle = true,
  fallback = null,
  children,
}: LazyWhenProps) => {
  const [isLoaded, setIsLoaded] = useState(false)

  useEffect(() => {
    if (loadsWhenIdle) {
      loadWhenIdle(part)
    }
  }, [loadsWhenIdle, part])

  useEffect(() => {
    if (!isNeeded) {
      return
    }
    const showWhenLoaded = async () => {
      await part.preload?.()
      setIsLoaded(true)
    }
    void showWhenLoaded()
  }, [isNeeded, part])

  return isLoaded ? (
    <Suspense fallback={fallback}>{children}</Suspense>
  ) : (
    fallback
  )
}
