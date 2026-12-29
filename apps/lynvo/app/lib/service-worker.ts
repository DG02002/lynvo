const INSTALL_WAIT_MS = 5000

export const activateWaitingWorker = (
  registration: ServiceWorkerRegistration | undefined
): boolean => {
  const waiting = registration?.waiting
  waiting?.postMessage("activate-update", { transfer: [] })
  return Boolean(waiting)
}

export const switchToNewestWorker = async (): Promise<void> => {
  if (!("serviceWorker" in navigator)) {
    return
  }
  const registration = await navigator.serviceWorker.getRegistration()
  await registration?.update()
  const newest = registration?.installing ?? registration?.waiting
  if (!newest) {
    return
  }
  const { promise, resolve } = Promise.withResolvers<undefined>()
  const activate = () => activateWaitingWorker(registration)
  newest.addEventListener("statechange", activate)
  navigator.serviceWorker.addEventListener(
    "controllerchange",
    () => resolve(undefined),
    { once: true }
  )
  setTimeout(() => resolve(undefined), INSTALL_WAIT_MS)
  activate()
  await promise
  newest.removeEventListener("statechange", activate)
}

let registration: Promise<ServiceWorkerRegistration | undefined> | undefined
export const registerServiceWorker = () => {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) {
    return Promise.resolve(undefined)
  }
  registration ??= navigator.serviceWorker.register("/sw.js").catch(() => {
    registration = undefined
    return undefined
  })
  return registration
}
