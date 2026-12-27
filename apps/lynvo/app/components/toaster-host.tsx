import { lazyRouteComponent } from "@tanstack/react-router"

import { LazyWhen } from "~/components/lazy-when"
import { useExternalStore } from "~/lib/external-store"
import { toasterWantedStore } from "~/lib/toaster"

const AppToaster = lazyRouteComponent(
  () => import("~/components/app-toaster"),
  "AppToaster"
)

export const ToasterHost = () => (
  <LazyWhen
    part={AppToaster}
    loadsWhenIdle={false}
    isNeeded={useExternalStore(toasterWantedStore)}
  >
    <AppToaster />
  </LazyWhen>
)
