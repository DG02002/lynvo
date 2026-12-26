const PLUGIN_SERVER_URL_MAX_LENGTH = 2048
const PLUGIN_SERVER_API_KEY_MAX_LENGTH = 4096

export interface CustomPluginServerFormValues {
  baseUrl: string
  apiKey: string
}

const isSecurePluginServerUrl = (value: string): boolean => {
  const url = URL.parse(value)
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

export const validateCustomPluginServer = ({
  value,
}: {
  readonly value: CustomPluginServerFormValues
}) => {
  const baseUrl = findBaseUrlProblem(value.baseUrl.trim())
  const apiKey =
    value.apiKey.length > PLUGIN_SERVER_API_KEY_MAX_LENGTH
      ? "API key is too long."
      : undefined
  return baseUrl || apiKey ? { fields: { baseUrl, apiKey } } : undefined
}
