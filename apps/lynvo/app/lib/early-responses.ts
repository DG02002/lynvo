type EarlyResponseName = "session" | "links"

declare global {
  interface Window {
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
  return response?.ok ? response : undefined
}
