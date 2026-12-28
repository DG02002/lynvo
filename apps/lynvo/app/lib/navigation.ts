import {
  useLocation as useRouterLocation,
  useRouter,
} from "@tanstack/react-router"
import type { ParsedLocation, RegisteredRouter } from "@tanstack/react-router"
import { useCallback, useMemo } from "react"

import { createExternalStore, useExternalStore } from "./external-store"

export type NavigationType = "push" | "replace" | "pop"

export interface AppLocation {
  readonly pathname: string
  readonly search: string
  readonly hash: string
  readonly state: unknown
  readonly key: string
}

export interface NavigateOptions {
  readonly replace?: boolean
  readonly state?: object
  readonly preventScrollReset?: boolean
}

let navigationType: NavigationType = "pop"

const shownLocationStore = createExternalStore<ParsedLocation | null>(null)

export const trackNavigation = (router: RegisteredRouter): void => {
  shownLocationStore.set(router.stores.location.get())
  router.subscribe("onLoad", ({ toLocation }) =>
    shownLocationStore.set(toLocation)
  )
  router.history.subscribe(({ action }) => {
    if (action.type === "PUSH") {
      navigationType = "push"
    } else if (action.type === "REPLACE") {
      navigationType = "replace"
    } else {
      navigationType = "pop"
    }
  })
}

export const getNavigationType = (): NavigationType => navigationType

export const useAppLocation = (): AppLocation => {
  const startLocation = useRouterLocation()
  const shownLocation = useExternalStore(shownLocationStore)
  const { pathname, searchStr, hash, state } = shownLocation ?? startLocation
  return useMemo(
    () => ({
      pathname,
      search: searchStr,
      hash: hash ? `#${hash}` : "",
      state,
      key: state.__TSR_key ?? "initial",
    }),
    [hash, pathname, searchStr, state]
  )
}

export const useAppNavigate = () => {
  const router = useRouter()
  return useCallback(
    async (
      to: string,
      { replace, state, preventScrollReset }: NavigateOptions = {}
    ): Promise<void> => {
      await router.navigate({
        href: to,
        replace,
        state,
        resetScroll: !preventScrollReset,
      })
    },
    [router]
  )
}
