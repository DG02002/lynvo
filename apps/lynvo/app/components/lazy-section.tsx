import { lazy } from "react"
import type { ComponentType } from "react"

import { whenIdle } from "~/lib/when-idle"

const waitForIdle = (): Promise<void> =>
  import.meta.env.SSR
    ? Promise.resolve()
    : new Promise((resolve) => {
        whenIdle(resolve)
      })

export const lazySection = (load: () => Promise<ComponentType>) =>
  lazy(async () => {
    await waitForIdle()
    return { default: await load() }
  })
