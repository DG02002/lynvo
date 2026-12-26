const BEARER_CREDENTIAL_PATTERN = /^Bearer\s+(.+)$/i

export const validateBearerCredential = async (
  request: Request,
  expectedApiKey: string | undefined
): Promise<boolean> => {
  const authorization = request.headers.get("authorization")
  if (!authorization || !expectedApiKey) {
    return false
  }

  const match = BEARER_CREDENTIAL_PATTERN.exec(authorization)
  if (!match) {
    return false
  }

  const encoder = new TextEncoder()
  const digest = async (value: string) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)))
  const [actualBytes, expectedBytes] = await Promise.all([
    digest(match[1]),
    digest(expectedApiKey),
  ])
  let difference = 0
  for (let index = 0; index < actualBytes.length; index += 1) {
    difference |= actualBytes[index] ^ expectedBytes[index]
  }
  return difference === 0
}
