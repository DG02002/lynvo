import { createFileRoute, redirect } from "@tanstack/react-router"

import { savePaths } from "~/lib/paths"

export const Route = createFileRoute("/_app/save/$")({
  beforeLoad: () => {
    throw redirect({ href: savePaths.root, replace: true })
  },
})
