import { createFileRoute, redirect } from "@tanstack/react-router"

export const Route = createFileRoute("/_app/settings/")({
  beforeLoad: () => {
    if (import.meta.env.SSR) {
      return
    }
    throw redirect({ href: "/settings/general", replace: true })
  },
})
