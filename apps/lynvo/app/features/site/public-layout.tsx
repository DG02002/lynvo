import { Outlet } from "@tanstack/react-router"

import { Footer } from "~/components/footer"
import { Header } from "~/components/header"
import { PublicAccountControls } from "~/components/header/public-account-controls"
import { NavigationProgress } from "~/components/navigation-progress"
import { ToasterHost } from "~/components/toaster-host"
import { useAppLocation } from "~/lib/navigation"
import { isDocsRoutePathname } from "~/lib/paths"

export const PublicLayout = () => {
  const { pathname } = useAppLocation()
  return (
    <>
      <NavigationProgress />
      <Header accountControls={<PublicAccountControls />} />
      <main data-site-content className="flex-1 pt-14 md:pt-16">
        <Outlet />
      </main>
      <ToasterHost />
      {!isDocsRoutePathname(pathname) && <Footer />}
    </>
  )
}
