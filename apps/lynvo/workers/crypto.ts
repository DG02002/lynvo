const KEY_VERSION = 1
const KEY_BYTES = 32
const NONCE_BYTES = 12

export interface SealedSecret {
  readonly ciphertext: string
  readonly nonce: string
  readonly keyVersion: number
}

const fromBase64 = (value: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(value), (character) => character.charCodeAt(0))

const toBase64 = (bytes: Uint8Array): string => {
  let binary = ""
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary)
}

export const toBase64Url = (bytes: Uint8Array): string =>
  toBase64(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")

export const fromBase64Url = (value: string): Uint8Array<ArrayBuffer> =>
  fromBase64(value.replaceAll("-", "+").replaceAll("_", "/"))

export const randomId = (byteCount = 16): string =>
  toBase64Url(crypto.getRandomValues(new Uint8Array(byteCount)))

export const sha256Hex = async (value: string): Promise<string> =>
  new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))
  ).toHex()

const cachedKeys = new Map<string, Promise<CryptoKey>>()

const cachedKey = (
  id: string,
  load: () => Promise<CryptoKey>
): Promise<CryptoKey> => {
  const existing = cachedKeys.get(id)
  if (existing) {
    return existing
  }
  const loading = load()
  cachedKeys.set(id, loading)
  loading.catch(() => cachedKeys.delete(id))
  return loading
}

const secretKey = (encodedKey: string): Promise<CryptoKey> =>
  cachedKey(`aes:${encodedKey}`, async () => {
    const bytes = fromBase64(encodedKey)
    if (bytes.byteLength !== KEY_BYTES) {
      throw new Error("The credential encryption key must contain 32 bytes.")
    }
    return await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ])
  })

export const signingKey = (secret: string): Promise<CryptoKey> =>
  cachedKey(
    `hmac:${secret}`,
    async () =>
      await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign", "verify"]
      )
  )

export const pluginServerScope = (
  userId: string,
  pluginServerId: string
): string => `plugin-server\0v1\0${userId}\0${pluginServerId}`

export const proxyProviderScope = (
  userId: string,
  legacyScopeId: string | null
): string =>
  `plugin-server\0v1\0${userId}\0${legacyScopeId ?? "proxy-provider:scrape-do"}`

export const pluginDomainScope = (input: {
  readonly userId: string
  readonly pluginServerId: string
  readonly pluginId: string
  readonly domain: string
}): string =>
  [input.userId, input.pluginServerId, input.pluginId, input.domain, "1"].join(
    "\0"
  )

export const savedLinkScope = (userId: string, targetUrl: string): string =>
  `saved-link-extraction\0v1\0${userId}\0${targetUrl}`

export const seal = async (
  encodedKey: string,
  scope: string,
  plaintext: string
): Promise<SealedSecret> => {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES))
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: nonce,
      additionalData: new TextEncoder().encode(scope),
    },
    await secretKey(encodedKey),
    new TextEncoder().encode(plaintext)
  )
  return {
    ciphertext: toBase64(new Uint8Array(ciphertext)),
    nonce: toBase64(nonce),
    keyVersion: KEY_VERSION,
  }
}

export const unseal = async (
  encodedKey: string,
  scope: string,
  secret: SealedSecret
): Promise<string> => {
  if (secret.keyVersion !== KEY_VERSION) {
    throw new Error("Unsupported credential encryption version.")
  }
  const plaintext = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: fromBase64(secret.nonce),
      additionalData: new TextEncoder().encode(scope),
    },
    await secretKey(encodedKey),
    fromBase64(secret.ciphertext)
  )
  return new TextDecoder().decode(plaintext)
}
