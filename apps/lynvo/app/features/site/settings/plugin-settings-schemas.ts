const PLUGIN_SERVER_URL_MAX_LENGTH = 2048
const PLUGIN_SERVER_API_KEY_MAX_LENGTH = 4096

export interface CustomPluginServerFormValues {
  baseUrl: string
  apiKey: string
}

const isSecurePluginServerUrl = (value: string): boolean => {
  const url = URL.canParse(value) ? new URL(value) : undefined
  return url?.protocol === "https:" || url?.hostname === "localhost"
}

const findBaseUrlProblem = (baseUrl: string): string | undefined => {
  if (baseUrl.length === 0) {
    return "Base URL is required."
  }
  if (baseUrl.length > PLUGIN_SERVER_URL_MAX_LENGTH) {
    return "Plugin server URL is too long."
  }
  return isSecurePluginServerUrl(baseUrl)
    ? undefined
    : "Plugin server base URL must use HTTPS."
}

export interface CustomPluginServerFieldErrors {
  readonly baseUrl?: string
  readonly apiKey?: string
}

export const validateCustomPluginServer = ({
  baseUrl,
  apiKey,
}: CustomPluginServerFormValues): CustomPluginServerFieldErrors => ({
  baseUrl: findBaseUrlProblem(baseUrl.trim()),
  apiKey:
    apiKey.length > PLUGIN_SERVER_API_KEY_MAX_LENGTH
      ? "API key is too long."
      : undefined,
})
