const BARE_LOCAL_ADDRESS = /^localhost(?=[:/]|$)/i

export interface PluginServerAddressRules {
  readonly allowLocal: boolean
}

export type PluginServerAddress =
  | {
      readonly ok: true
      readonly baseUrl: string
      readonly requiresApiKey: boolean
    }
  | { readonly ok: false; readonly problem: string }

const refuse = (problem: string): PluginServerAddress => ({
  ok: false,
  problem,
})

export const readPluginServerAddress = (
  value: string,
  { allowLocal }: PluginServerAddressRules
): PluginServerAddress => {
  const entered = value.trim()
  if (!entered) {
    return refuse("Enter the Plugin Server URL.")
  }
  const url = URL.parse(
    allowLocal ? entered.replace(BARE_LOCAL_ADDRESS, "http://$&") : entered
  )
  if (!url) {
    return refuse("Enter a full URL, such as https://plugins.example.com.")
  }
  const isLocal = allowLocal && url.hostname === "localhost"
  if (url.protocol !== "https:" && !(isLocal && url.protocol === "http:")) {
    return refuse(
      allowLocal
        ? "Plugin Server URL must use HTTPS, or http://localhost for a local server."
        : "Plugin Server URL must use HTTPS."
    )
  }
  url.pathname = url.pathname.replace(/\/+$/, "")
  url.search = ""
  url.hash = ""
  return {
    ok: true,
    baseUrl: url.toString().replace(/\/$/, ""),
    requiresApiKey: !isLocal,
  }
}
