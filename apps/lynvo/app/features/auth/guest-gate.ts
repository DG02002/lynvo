import { redirect } from "@tanstack/react-router"
import type { ParsedLocation } from "@tanstack/react-router"

import { normalizeReturnTo } from "~/lib/auth-cookie"
import { savePaths } from "~/lib/paths"
import { ensureSession } from "~/lib/session-store"

export const requireGuest = async ({
  location,
}: {
  location: ParsedLocation
}): Promise<void> => {
  if (import.meta.env.SSR) {
    return
  }
  const session = await ensureSession().catch(() => undefined)
  if (session?.status !== "member") {
    return
  }
  const requested = normalizeReturnTo(
    new URLSearchParams(location.searchStr).get("redirect") ?? undefined
  )
  const destination = requested === "/" ? savePaths.root : requested
  throw redirect({
    href: location.hash.startsWith("share=")
      ? `${savePaths.root}#${location.hash}`
      : destination,
    replace: true,
  })
}
