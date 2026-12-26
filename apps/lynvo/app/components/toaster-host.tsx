import { lazy } from "react"

import { LazyWhen } from "~/components/lazy-when"
import { useExternalStore } from "~/lib/external-store"
import { toasterWantedStore } from "~/lib/toaster"

const AppToaster = lazy(() =>
  import("~/components/app-toaster").then((module) => ({
    default: module.AppToaster,
  }))
)

export const ToasterHost = () => (
  <LazyWhen isNeeded={useExternalStore(toasterWantedStore)}>
    <AppToaster />
  </LazyWhen>
)
