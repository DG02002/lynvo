type EarlyResponseName = "session" | "links" | "deviceCode"

declare global {
  interface Window {
    lynvoEarlyLibrary?: WeakMap<Response, Promise<unknown>>
    lynvoEarlyResponses?: Partial<
      Record<EarlyResponseName, Promise<Response | undefined>>
    >
  }
}

export const takeEarlyResponse = async (
  name: EarlyResponseName
): Promise<Response | undefined> => {
  const early = window.lynvoEarlyResponses
  const pending = early?.[name]
  if (!early || !pending) {
    return undefined
  }
  delete early[name]
  const response = await pending
  return name === "deviceCode" || response?.ok ? response : undefined
}
