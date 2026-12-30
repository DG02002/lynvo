import { createRouter } from "@tanstack/react-router"
import type { ParsedLocation, RouterHistory } from "@tanstack/react-router"

import { allowCanceledFades } from "~/lib/canceled-fades"
import { isDocsRoutePathname } from "~/lib/paths"
import { parseSearchValues, stringifySearchValues } from "~/lib/search-params"
import { getReducedVisualEffectsEnabled } from "~/lib/settings/reduced-visual-effects-preference"

import { routeTree } from "./routeTree.gen"

const canFadePage = (): boolean =>
  document.visibilityState === "visible" && !document.activeViewTransition

const isInstantNavigation = (
  from: ParsedLocation,
  to: ParsedLocation
): boolean =>
  (isDocsRoutePathname(from.pathname) && isDocsRoutePathname(to.pathname)) ||
  (from.pathname === to.pathname && from.searchStr === to.searchStr)

export const createAppRouter = ({
  history,
  hasViewTransitions = false,
  hasScrollRestoration = false,
}: {
  history?: RouterHistory
  hasViewTransitions?: boolean
  hasScrollRestoration?: boolean
} = {}) => {
  const router = createRouter({
    routeTree,
    history,
    defaultPreload: "intent",
    defaultPreloadDelay: getReducedVisualEffectsEnabled() ? 150 : 0,
    defaultViewTransition: hasViewTransitions && {
      types: ({ fromLocation, toLocation }) =>
        canFadePage() &&
        !(fromLocation && isInstantNavigation(fromLocation, toLocation)) &&
        [],
    },
    parseSearch: parseSearchValues,
    stringifySearch: stringifySearchValues,
    scrollRestoration: hasScrollRestoration,
  })
  allowCanceledFades(router)
  return router
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>
  }
}
