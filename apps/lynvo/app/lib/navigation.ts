import {
  useLocation as useRouterLocation,
  useRouter,
} from "@tanstack/react-router"
import type { RouterHistory } from "@tanstack/react-router"
import { useCallback, useMemo } from "react"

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

export const trackNavigationType = (history: RouterHistory): void => {
  history.subscribe(({ action }) => {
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
  const { pathname, searchStr, hash, state } = useRouterLocation()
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
