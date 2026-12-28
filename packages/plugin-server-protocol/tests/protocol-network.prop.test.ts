import { assert, integer, property, asyncProperty, array } from "fast-check"
import { expect, it, vi } from "vitest"

import {
  fetchValidatedRedirects,
  isBlockedIpUrl,
  isLocalUrl,
} from "../src/index"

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

it("shares one deadline across redirects even if a transport ignores abort", async () => {
  const redirected = Promise.withResolvers<void>()
  vi.useFakeTimers()
  try {
    const signals = new Set<AbortSignal | null | undefined>()
    const response = fetchValidatedRedirects(
      "https://public.example/start",
      {},
      {
        validateUrl: (value) => new URL(value),
        maxRedirects: 4,
        maximumResponseBytes: 1024,
        timeoutMs: 100,
        fetch: async (_url, init) => {
          signals.add(init?.signal)
          if (new Request(_url).url.endsWith("/next")) {
            redirected.resolve()
            return await Promise.withResolvers<Response>().promise
          }
          return Response.redirect("https://public.example/next", 302)
        },
      }
    )
    const rejection = expect(response).rejects.toMatchObject({
      name: "TimeoutError",
    })
    await redirected.promise
    await vi.advanceTimersByTimeAsync(100)
    await rejection
    expect(signals.size).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})

it("strips sensitive request headers on cross-origin redirects by default", async () => {
  const seen: Array<Headers> = []
  await fetchValidatedRedirects(
    "https://a.example/",
    {
      headers: {
        authorization: "Bearer private",
        cookie: "id=test",
        "proxy-authorization": "Basic private",
      },
    },
    {
      validateUrl: (value) => new URL(value),
      maxRedirects: 1,
      maximumResponseBytes: 100,
      timeoutMs: 1000,
      fetch: async (_url, init) => {
        seen.push(new Headers(init?.headers))
        return seen.length === 1
          ? Response.redirect("https://b.example/")
          : new Response(null)
      },
    }
  )
  expect(seen[0].has("authorization")).toBe(true)
  expect([...seen[1].keys()]).toEqual([])
})

it("blocks local names with a DNS root suffix and link-local literals", () => {
  expect(isLocalUrl(new URL("https://api.localhost./"))).toBe(true)
  expect(isBlockedIpUrl(new URL("https://[fe80::1]/"))).toBe(true)
  expect(isBlockedIpUrl(new URL("https://169.254.169.254/"))).toBe(true)
})

it("bounds streamed bytes across arbitrary chunk boundaries", async () => {
  await assert(
    asyncProperty(
      array(integer({ min: 1, max: 96 }), { minLength: 1, maxLength: 14 }),
      integer({ min: 1, max: 512 }),
      async (sizes, limit) => {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            for (const size of sizes) {
              controller.enqueue(new Uint8Array(size))
            }
            controller.close()
          },
        })
        const response = await fetchValidatedRedirects(
          "https://media.example/",
          {},
          {
            validateUrl: (value) => new URL(value),
            maxRedirects: 0,
            maximumResponseBytes: limit,
            timeoutMs: 1000,
            fetch: async () => new Response(stream),
          }
        )
        const total = sizes.reduce((sum, size) => sum + size, 0)
        if (total > limit) {
          await expect(response.arrayBuffer()).rejects.toMatchObject({
            code: "RESPONSE_TOO_LARGE",
          })
        } else {
          expect((await response.arrayBuffer()).byteLength).toBe(total)
        }
      }
    )
  )
})
