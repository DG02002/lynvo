import { createRootRoute, HeadContent, Outlet } from "@tanstack/react-router"

import { ErrorPage } from "~/features/site/pages/error"
import { NotFoundPage } from "~/features/site/pages/not-found"
import { useDialogNavigation } from "~/hooks/use-spatial-navigation"

const RootLayout = () => {
  useDialogNavigation()
  return (
    <>
      <HeadContent />
      <Outlet />
    </>
  )
}

export const Route = createRootRoute({
  head: () => ({ meta: [{ title: "Lynvo" }] }),
  component: RootLayout,
  errorComponent: ErrorPage,
  notFoundComponent: NotFoundPage,
})
