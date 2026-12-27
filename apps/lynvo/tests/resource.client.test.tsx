import { afterEach, expect, it, vi } from "vitest"

import { createResource, invalidateResources } from "~/lib/resource"

afterEach(() => {
  sessionStorage.clear()
  vi.useRealTimers()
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

it("shows an answer even when a newer load fails", async () => {
  vi.useFakeTimers()
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  const first = Promise.withResolvers<string>()
  const load = vi
    .fn<() => Promise<string>>()
    .mockReturnValueOnce(first.promise)
    .mockRejectedValue(new Error("off"))
  const resource = createResource(load)
  const reloads = [resource.reload(), resource.reload()]
  first.resolve("added")
  await vi.advanceTimersByTimeAsync(0)
  expect(resource.getState().data).toBe("added")
  await vi.runAllTimersAsync()
  await Promise.all(reloads)
  expect(resource.getState().data).toBe("added")
})

it("shows an answer without waiting for a newer slow load", async () => {
  const newer = Promise.withResolvers<string>()
  const answers = [Promise.resolve("added"), newer.promise]
  const resource = createResource(
    async () => (await answers.shift()) ?? "missing"
  )
  const first = resource.reload()
  const second = resource.reload()
  await first
  expect(resource.getState()).toMatchObject({ data: "added", isLoading: true })
  newer.resolve("newest")
  await second
  expect(resource.getState()).toMatchObject({
    data: "newest",
    isLoading: false,
  })
})

it("tries again when the load after a change fails", async () => {
  vi.useFakeTimers()
  const load = vi
    .fn<() => Promise<string>>()
    .mockRejectedValueOnce(new Error("off"))
    .mockResolvedValue("added")
  const resource = createResource(load)
  const reload = resource.reload()
  await vi.runAllTimersAsync()
  await reload
  expect(resource.getState()).toEqual({
    data: "added",
    error: undefined,
    isLoading: false,
  })
})

it("does not reject when the load after a change keeps failing", async () => {
  vi.useFakeTimers()
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  const resource = createResource(() => Promise.reject(new Error("off")))
  const reload = resource.reload()
  await vi.runAllTimersAsync()
  await expect(reload).resolves.toBeUndefined()
  expect(resource.getState().error).toBeInstanceOf(Error)
})
