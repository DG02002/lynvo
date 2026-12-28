import "./app.css"
import "./tv-bro.css"

const needsPolyfills =
  !("groupBy" in Object) ||
  !("any" in AbortSignal) ||
  !("withResolvers" in Promise) ||
  !("canParse" in URL) ||
  !("toSorted" in Array.prototype)

if (needsPolyfills) {
  const { installPolyfills } = await import("./lib/tv-webview-polyfills")
  installPolyfills()
}
const { startApp } = await import("./app-client")
void startApp()
