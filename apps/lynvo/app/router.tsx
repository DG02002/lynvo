import { createRouter } from "@tanstack/react-router"
import type { RouterHistory } from "@tanstack/react-router"

import { parseSearchValues, stringifySearchValues } from "~/lib/search-params"

import { routeTree } from "./routeTree.gen"

export const createAppRouter = ({
  history,
  hasViewTransitions = false,
  hasScrollRestoration = false,
}: {
  history?: RouterHistory
  hasViewTransitions?: boolean
  hasScrollRestoration?: boolean
} = {}) =>
  createRouter({
    routeTree,
    history,
    defaultPreload: "intent",
    defaultPreloadDelay: 0,
    defaultViewTransition: hasViewTransitions && {
      types: ({ fromLocation, toLocation }) =>
        fromLocation?.pathname === toLocation.pathname &&
        fromLocation.searchStr === toLocation.searchStr
          ? false
          : [],
    },
    parseSearch: parseSearchValues,
    stringifySearch: stringifySearchValues,
    scrollRestoration: hasScrollRestoration,
  })

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>
  }
}
