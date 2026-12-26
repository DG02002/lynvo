import { StrictMode, startTransition } from "react"
import { hydrateRoot } from "react-dom/client"
import { HydratedRouter } from "react-router/dom"

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <HydratedRouter useTransitions />
    </StrictMode>
  )
})

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const registration = navigator.serviceWorker.register("/sw.js")
  void registration.catch(() => undefined)
}
