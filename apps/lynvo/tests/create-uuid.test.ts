import { it, expect, vi } from "vitest"

import { createUuid } from "~/lib/create-uuid"

it("generates version 4 IDs on HTTP origins without randomUUID", ({
  onTestFinished,
}) => {
  const getRandomValues = crypto.getRandomValues.bind(crypto)
  vi.stubGlobal("crypto", { getRandomValues })
  onTestFinished(() => {
    vi.unstubAllGlobals()
  })
  const id = createUuid()
  expect(id).toMatch(
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u
  )
  expect(createUuid()).not.toBe(id)
})
