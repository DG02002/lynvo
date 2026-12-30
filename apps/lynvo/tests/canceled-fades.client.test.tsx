import { setTimeout } from "node:timers/promises"

import { afterEach, expect, it, vi } from "vitest"

import { allowCanceledFades } from "~/lib/canceled-fades"

const rejectWith = async (error: Error): Promise<void> => {
  throw error
}

const fadeWith = async (error: Error) => {
  const unhandled = vi.fn<(reason: unknown) => void>()
  process.on("unhandledRejection", unhandled)
  Object.assign(document, { activeViewTransition: null })
  const router = {
    startViewTransition: async (update: () => Promise<void>) => {
      Object.assign(document, {
        activeViewTransition: { ready: rejectWith(error) },
      })
      await update()
    },
  }
  allowCanceledFades(router)
  const update = vi.fn<() => Promise<void>>(async () => undefined)
  await router.startViewTransition(update)
  await setTimeout(10)
  process.off("unhandledRejection", unhandled)
  expect(update).toHaveBeenCalledOnce()
  return unhandled.mock.calls.length
}

afterEach(() => {
  Reflect.deleteProperty(document, "activeViewTransition")
})

it.each(["InvalidStateError", "AbortError"])(
  "still changes the page when the browser cancels the fade with %s",
  async (name) => {
    expect(await fadeWith(new DOMException("Document hidden", name))).toBe(0)
  }
)

it("still reports a fade that breaks for another reason", async () => {
  expect(await fadeWith(new TypeError("Broken fade"))).toBe(1)
})
