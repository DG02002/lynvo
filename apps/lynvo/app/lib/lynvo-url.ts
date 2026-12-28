import { PRODUCTION_ORIGIN } from "~/lib/page-head"

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"])

export const isLynvoUrl = (value: string): boolean => {
  const { origin, hostname } = new URL(value)
  return (
    origin === window.location.origin ||
    origin === PRODUCTION_ORIGIN ||
    LOCAL_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".localhost")
  )
}
