import { describe, expect, it } from "vitest"

import { matchPluginServerUrl } from "../src/index"

describe("Plugin Server URL matching", () => {
  it("treats regular expression metacharacters as literals", () => {
    expect(
      matchPluginServerUrl("https://source.example/media123", [
        {
          hosts: ["source.example"],
          pathPatterns: [String.raw`/media\d+`],
        },
      ])
    ).toBe(false)
  })

  it("preserves single and double wildcard path semantics", () => {
    const matcher = {
      hosts: ["source.example"],
      pathPatterns: ["/media/**"],
    }

    expect(
      matchPluginServerUrl("https://source.example/media/a/b", [matcher])
    ).toBe(true)
    expect(
      matchPluginServerUrl("https://source.example/other", [matcher])
    ).toBe(false)
  })
})

it("rejects repeated wildcard prefixes without backtracking", () => {
  expect(
    matchPluginServerUrl("https://source.example/" + "a".repeat(128), [
      {
        hosts: ["source.example"],
        pathPatterns: ["/" + "*a".repeat(64) + "*b"],
      },
    ])
  ).toBe(false)
})
