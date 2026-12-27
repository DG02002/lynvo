import { describe, expect, it } from "vitest"

import { paginateUpstream } from "../src/sources/pagination"

describe("paginateUpstream", () => {
  it("collects nodes across continuation pages", async () => {
    const calls: Array<string> = []
    const result = await paginateUpstream(
      async (token) => {
        calls.push(token)
        return token
          ? { value: ["second"] }
          : { value: ["first"], nextToken: "continuation" }
      },
      (page) => page,
      { sourceName: "Test Index" }
    )

    expect(result).toEqual({
      nodes: ["first", "second"],
      isIncomplete: false,
    })
    expect(calls).toEqual(["", "continuation"])
  })

  const endlessPages = async (token: string) => ({
    value: [token],
    nextToken: `${token}+`,
  })

  it("rejects a source that repeats its token without any nodes", async () => {
    await expect(
      paginateUpstream(
        async () => ({ value: [], nextToken: "repeated" }),
        (page) => page,
        { sourceName: "Test Index" }
      )
    ).rejects.toThrow("Test Index could not be read completely.")
  })

  it("keeps the pages it has when the time is over", async () => {
    let time = 0
    const { nodes, isIncomplete } = await paginateUpstream(
      (token) => {
        time += 9000
        return endlessPages(token)
      },
      (page) => page,
      { sourceName: "Test Index", startedAtMs: 0, now: () => time }
    )
    expect(isIncomplete).toBe(true)
    expect(nodes).toHaveLength(5)
  })

  it("keeps the pages it has when a later page fails", async () => {
    const result = await paginateUpstream(
      (token) =>
        token.length > 2
          ? Promise.reject(new Error("The source failed."))
          : endlessPages(token),
      (page) => page,
      { sourceName: "Test Index" }
    )
    expect(result).toEqual({ nodes: ["", "+", "++"], isIncomplete: true })
  })

  it("reports a failure on the first page", async () => {
    await expect(
      paginateUpstream(
        () => Promise.reject(new Error("The source failed.")),
        () => [],
        { sourceName: "Test Index" }
      )
    ).rejects.toThrow("The source failed.")
  })

  it("shares the growing folder at most once a second", async () => {
    let time = 0
    const shared: Array<number> = []
    await paginateUpstream(
      (token) => {
        time += 400
        return endlessPages(token)
      },
      (page) => page,
      {
        sourceName: "Test Index",
        startedAtMs: 0,
        now: () => time,
        onFirstPages: (nodes) => shared.push(nodes.length),
      }
    )
    expect(shared.slice(0, 3)).toEqual([1, 4, 7])
  })
})
