import {
  realtimeStatusStore,
  serverBuildTimeStore,
} from "~/lib/realtime/client"
import {
  registerServiceWorker,
  activateWaitingWorker,
} from "~/lib/service-worker"
import { showToast } from "~/lib/toast-notifications"

const UPDATE_TOAST_ID = "app-update"

let registration: ServiceWorkerRegistration | undefined
let isActivating = false

const activateUpdate = (): void => {
  isActivating = true
  if (!activateWaitingWorker(registration)) {
    window.location.reload()
  }
}

const offerUpdate = (): void => {
  void showToast({
    id: UPDATE_TOAST_ID,
    type: "info",
    title: "Update available",
    description: "Reload Lynvo to use the newest version.",
    timeout: 0,
    actionProps: { children: "Reload", onClick: activateUpdate },
  })
}

const offerWhenInstalled = (worker: ServiceWorker | null): void => {
  worker?.addEventListener("statechange", () => {
    if (worker.state === "installed" && navigator.serviceWorker.controller) {
      offerUpdate()
    }
  })
}

const checkServerBuild = async (): Promise<void> => {
  const serverBuildTime = serverBuildTimeStore.getSnapshot()
  if (!serverBuildTime || serverBuildTime === __BUILD_TIME__) {
    return
  }
  if (!registration) {
    offerUpdate()
    return
  }
  try {
    await registration.update()
  } catch {
    return
  }
  if (registration.waiting) {
    offerUpdate()
  }
}

let isStarted = false
export const startAppUpdates = async (): Promise<void> => {
  if (isStarted || !import.meta.env.PROD) {
    return
  }
  isStarted = true
  serverBuildTimeStore.subscribe(() => void checkServerBuild())
  if (!("serviceWorker" in navigator)) {
    return
  }
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (isActivating) {
      window.location.reload()
    }
  })
  registration = await registerServiceWorker()
  if (!registration) {
    return
  }
  if (registration.waiting && navigator.serviceWorker.controller) {
    offerUpdate()
  }
  offerWhenInstalled(registration.installing)
  registration.addEventListener("updatefound", () =>
    offerWhenInstalled(registration?.installing ?? null)
  )
  void checkServerBuild()
  realtimeStatusStore.subscribe(() => void checkServerBuild())
}
