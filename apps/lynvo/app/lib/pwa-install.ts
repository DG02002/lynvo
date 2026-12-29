import { getIsTvBroAndroidTv } from "./client-profile"
import { createExternalStore, useExternalStore } from "./external-store"
interface InstallPrompt extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}
const promptStore = createExternalStore<InstallPrompt | undefined>(undefined)
const standalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches
if (globalThis.window !== undefined) {
  window.addEventListener("beforeinstallprompt", (event) => {
    if (!getIsTvBroAndroidTv() && !standalone() && "prompt" in event) {
      event.preventDefault()
      promptStore.set(event as InstallPrompt)
    }
  })
  window.addEventListener("appinstalled", () => promptStore.set(undefined))
}
export const useCanInstallApp = () =>
  Boolean(useExternalStore(promptStore)) &&
  !getIsTvBroAndroidTv() &&
  !standalone()
export const installApp = async () => {
  const prompt = promptStore.getSnapshot()
  if (!prompt) {
    return false
  }
  promptStore.set(undefined)
  try {
    await prompt.prompt()
    return (await prompt.userChoice).outcome === "accepted"
  } catch {
    return false
  }
}
