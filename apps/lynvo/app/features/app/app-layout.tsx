import { Outlet, lazyRouteComponent } from "@tanstack/react-router"

import { Footer } from "~/components/footer"
import { Header } from "~/components/header"
import { HeaderAccountControls } from "~/components/header/account-controls"
import { LazyWhen } from "~/components/lazy-when"
import { NavigationProgress } from "~/components/navigation-progress"
import { ToasterHost } from "~/components/toaster-host"
import { useBackDismissBlocker } from "~/hooks/use-back-dismiss"
import { useDialogNavigation } from "~/hooks/use-spatial-navigation"
import { useAppLocation } from "~/lib/navigation"
import { hasSaveGroupSearchParam, savePaths } from "~/lib/paths"
import { useRemotePlay } from "~/lib/remote-play"

import { PlaybackDialogs } from "./playback-dialogs"

const ReceiverOverlay = lazyRouteComponent(
  () => import("~/components/receiver-overlay"),
  "ReceiverOverlay"
)

const RemotePlayReceiver = () => {
  const { controllers } = useRemotePlay()
  return controllers.length > 0 ? (
    <LazyWhen part={ReceiverOverlay} isNeeded>
      <ReceiverOverlay />
    </LazyWhen>
  ) : null
}

export const AppLayout = () => {
  useDialogNavigation()
  useBackDismissBlocker()
  const { pathname, search } = useAppLocation()
  const isSaveRoute = pathname.replace(/\/+$/, "") === savePaths.root
  const isImmersive =
    pathname.startsWith(savePaths.folderPrefix) ||
    (isSaveRoute && hasSaveGroupSearchParam(search))

  return (
    <>
      <NavigationProgress />
      {!isImmersive && (
        <Header
          accountControls={
            <HeaderAccountControls showSaveAction={!isSaveRoute} />
          }
        />
      )}
      <main
        data-site-content
        className={isImmersive ? "flex-1 pt-0" : "flex-1 pt-14 md:pt-16"}
      >
        <Outlet />
      </main>
      {!isImmersive && <Footer />}
      <RemotePlayReceiver />
      <PlaybackDialogs />
      <ToasterHost />
    </>
  )
}
