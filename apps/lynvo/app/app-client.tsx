import { RouterProvider } from "@tanstack/react-router"

import "~/lib/pwa-install"
import { StrictMode, useLayoutEffect } from "react"
import type { ReactNode } from "react"
import { createRoot, hydrateRoot } from "react-dom/client"

import { syncClientProfileAttribute } from "~/lib/client-profile"
import { syncDevelopmentFreezeUsageCookie } from "~/lib/development-settings"
import { keepEarlyLinkInput } from "~/lib/early-link-input"
import { trackNavigation } from "~/lib/navigation"
import { isAppRoutePathname } from "~/lib/paths"
import { registerServiceWorker } from "~/lib/service-worker"
import { getSessionUser } from "~/lib/session-store"
import {
  syncReducedVisualEffectsAttribute,
  getReducedVisualEffectsEnabled,
} from "~/lib/settings/reduced-visual-effects-preference"
import { applyTheme, followSystemTheme } from "~/lib/theme"

import { recoverFromMissingChunks } from "./missing-chunks"
import { createAppRouter } from "./router"

const SHELL_HEAD_SELECTOR = "title, meta[name=description], meta[name=robots]"

const startRuntimeEarly = async (): Promise<void> => {
  if (isAppRoutePathname(window.location.pathname) && getSessionUser()) {
    const { startAppRuntime } = await import("./app-runtime")
    void startAppRuntime()
  }
}

const isHydratable = (container: HTMLElement): boolean =>
  container.dataset.prerendered === "page" &&
  !new URLSearchParams(window.location.search).has("type")

const findRoot = (): HTMLElement => {
  const container = document.getElementById("root")
  if (!container) {
    throw new Error("The page is missing its root element.")
  }
  return container
}

const removeShellHead = (): void => {
  for (const element of document.head.querySelectorAll(SHELL_HEAD_SELECTOR)) {
    element.remove()
  }
}

const AfterFirstRender = ({ run }: { readonly run: () => void }) => {
  useLayoutEffect(run, [run])
  return null
}

const renderOverShell = (container: HTMLElement, app: ReactNode): void => {
  const markShellReplaced = () => {
    delete container.dataset.prerendered
  }
  removeShellHead()
  keepEarlyLinkInput()
  createRoot(container).render(
    <>
      {app}
      <AfterFirstRender run={markShellReplaced} />
    </>
  )
}

const prepareClient = () => {
  recoverFromMissingChunks()
  applyTheme()
  followSystemTheme()
  syncClientProfileAttribute()
  syncReducedVisualEffectsAttribute()
  syncDevelopmentFreezeUsageCookie()
  void startRuntimeEarly()
  if (!isAppRoutePathname(window.location.pathname)) {
    void registerServiceWorker()
  }
}
export const startApp = async (): Promise<void> => {
  prepareClient()
  const container = findRoot()
  const router = createAppRouter({
    hasViewTransitions: !getReducedVisualEffectsEnabled(),
    hasScrollRestoration: true,
  })
  const app = (
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>
  )
  const canHydrate = isHydratable(container)
  if (canHydrate) {
    router.ssr = { manifest: undefined }
  }
  await router.load()
  trackNavigation(router)
  if (canHydrate) {
    hydrateRoot(container, app)
    return
  }
  renderOverShell(container, app)
}
