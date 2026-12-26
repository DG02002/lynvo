import { assert, integer, property } from "fast-check"
import { expect, it } from "vitest"

import { isBlockedIpUrl } from "../src/index"

it("blocks private IPv4 addresses in plain, mapped, NAT64 and octal forms", () => {
  const octet = integer({ min: 0, max: 255 })
  return assert(
    property(octet, octet, octet, (b, c, d) => {
      const ip = `10.${b}.${c}.${d}`
      for (const host of [
        ip,
        `[::ffff:${ip}]`,
        `[64:ff9b::${ip}]`,
        `012.${b}.${c}.${d}`,
      ]) {
        expect(isBlockedIpUrl(new URL(`https://${host}/`))).toBe(true)
      }
    })
  )
})
