import { readPluginServerAddress } from "~shared/plugin-server-address"

const PLUGIN_SERVER_URL_MAX_LENGTH = 2048
const PLUGIN_SERVER_API_KEY_MAX_LENGTH = 4096

export interface CustomPluginServerFormValues {
  baseUrl: string
  apiKey: string
}

export interface CustomPluginServerFieldErrors {
  readonly baseUrl?: string
  readonly apiKey?: string
}

const readAddress = (baseUrl: string) =>
  readPluginServerAddress(baseUrl, { allowLocal: import.meta.env.DEV })

export const isApiKeyOptional = (baseUrl: string): boolean => {
  const address = readAddress(baseUrl)
  return address.ok && !address.requiresApiKey
}

const findBaseUrlProblem = (baseUrl: string): string | undefined => {
  if (baseUrl.length > PLUGIN_SERVER_URL_MAX_LENGTH) {
    return "Plugin Server URL is too long."
  }
  const address = readAddress(baseUrl)
  return address.ok ? undefined : address.problem
}

const findApiKeyProblem = ({
  baseUrl,
  apiKey,
}: CustomPluginServerFormValues): string | undefined => {
  if (apiKey.length > PLUGIN_SERVER_API_KEY_MAX_LENGTH) {
    return "API key is too long."
  }
  return apiKey.trim() || isApiKeyOptional(baseUrl)
    ? undefined
    : "Enter the Plugin Server API key."
}

export const validateCustomPluginServer = (
  values: CustomPluginServerFormValues
): CustomPluginServerFieldErrors => ({
  baseUrl: findBaseUrlProblem(values.baseUrl),
  apiKey: findApiKeyProblem(values),
})
