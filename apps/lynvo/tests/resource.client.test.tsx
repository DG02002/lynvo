import { afterEach, expect, it, vi } from "vitest"

import { createResource, invalidateResources } from "~/lib/resource"

afterEach(() => {
  sessionStorage.clear()
  vi.restoreAllMocks()
})

it("loads once for everyone who asks and reuses a recent answer", async () => {
  const load = vi.fn(async () => 1)
  const resource = createResource(load)
  await Promise.all([resource.refresh(), resource.refresh()])
  await resource.refresh()
  expect(load).toHaveBeenCalledTimes(1)
  expect(resource.getState()).toEqual({
    data: 1,
    error: undefined,
    isLoading: false,
  })
})

it("keeps the newest answer when an older one arrives late", async () => {
  const older = Promise.withResolvers<string>()
  const answers = [older.promise, Promise.resolve("new")]
  const resource = createResource(
    async () => (await answers.shift()) ?? "missing"
  )
  const first = resource.reload()
  await resource.reload()
  older.resolve("old")
  await first
  expect(resource.getState().data).toBe("new")
})

it("keeps the last data when a refresh fails", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  const answers = [Promise.resolve("saved"), Promise.reject(new Error("off"))]
  const resource = createResource(
    async () => (await answers.shift()) ?? "missing"
  )
  await resource.reload()
  await resource.retry()
  const { data, error, isLoading } = resource.getState()
  expect({ data, isLoading }).toEqual({ data: "saved", isLoading: false })
  expect(error).toBeInstanceOf(Error)
})

it("shows the data saved in this tab and loads again after a change", async () => {
  await createResource(async () => ["before"], "test").reload()
  const load = vi.fn(async () => ["after"])
  const resource = createResource(load, "test")
  expect(resource.getState().data).toEqual(["before"])
  await resource.refresh()
  expect(resource.getState().data).toEqual(["after"])
  const stop = resource.subscribe(() => undefined)
  invalidateResources(["test"])
  await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2))
  stop()
})
