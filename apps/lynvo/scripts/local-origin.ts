const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"])
const DEFAULT_APP_ORIGIN = "http://localhost:5173"

export const readLocalAppOrigin = (): URL => {
  const value = process.env.LYNVO_SEED_ORIGIN ?? DEFAULT_APP_ORIGIN
  const origin = URL.parse(value)
  const isLocal =
    origin?.protocol === "http:" &&
    LOCAL_HOSTNAMES.has(origin.hostname) &&
    origin.href === `${origin.origin}/`
  if (!isLocal) {
    throw new Error(
      `LYNVO_SEED_ORIGIN must be a local HTTP origin such as ${DEFAULT_APP_ORIGIN}.`
    )
  }
  return origin
}
