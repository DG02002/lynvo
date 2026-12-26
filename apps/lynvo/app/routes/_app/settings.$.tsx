import { createFileRoute, redirect } from "@tanstack/react-router"

export const Route = createFileRoute("/_app/settings/$")({
  beforeLoad: () => {
    throw redirect({ href: "/settings/general", replace: true })
  },
})
