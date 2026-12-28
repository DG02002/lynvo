import { describe, expect, it } from "vitest"

import {
  canPluginServerAttemptUrl,
  canPluginServerAttemptTarget,
  createNodeExtractRequest,
  createSourceExtractRequest,
  getMatchedPlugin,
  parsePluginServerManifestContract,
  validPluginServerManifestFixture,
} from "../src/index"
import type { PluginMetadata } from "../src/index"

const examplePlugin: PluginMetadata = {
  id: "source",
  displayName: "Source",
  status: "active",
  version: "1.0.0",
  matchers: [{ hosts: ["example.com"] }],
}

const parsePlugins = (...plugins: ReadonlyArray<object>) =>
  parsePluginServerManifestContract({
    ...validPluginServerManifestFixture,
    plugins,
  })

const readIssue = (...plugins: ReadonlyArray<object>) =>
  parsePlugins(...plugins).issues[0]

describe("Plugin Server Manifest", () => {
  it("keeps every optional Plugin field", () => {
    const plugin = {
      ...examplePlugin,
      description: "A source adapter.",
      homepage: "https://example.com",
      iconUrl: "https://icons.example/source.svg",
      usageMultiplier: 5,
      proxyCreditUsage: "Uses 5 proxy credits for rendering.",
      credential: { kind: "domain-password", scope: "domain", required: false },
    }
    expect(parsePlugins(plugin).value?.plugins[0]).toMatchObject(plugin)
  })

  it("keeps server features and the proxy provider", () => {
    const manifest = {
      ...validPluginServerManifestFixture,
      features: { basicAuth: true },
      proxyProvider: "scrape-do",
    }
    expect(parsePluginServerManifestContract(manifest).value).toMatchObject(
      manifest
    )
  })

  it.each([
    ["status", { ...examplePlugin, status: undefined }, "Unexpected literal"],
    ["version", { ...examplePlugin, version: undefined }, "Expected a string"],
    [
      "usageMultiplier",
      { ...examplePlugin, usageMultiplier: 0 },
      "Expected a positive number",
    ],
    [
      "iconUrl",
      { ...examplePlugin, iconUrl: "https://icons.example/plugin.jpg" },
      "Use a direct HTTPS WebP, PNG, or SVG URL.",
    ],
  ])("names a wrong %s", (field, plugin, message) => {
    expect(readIssue(plugin)).toEqual({ path: `plugins.0.${field}`, message })
  })

  it("requires Plugins with distinct ids and a namespaced server id", () => {
    expect(readIssue()).toEqual({
      path: "plugins",
      message: "Expected a nonempty array",
    })
    expect(readIssue(examplePlugin, examplePlugin)).toEqual({
      path: "plugins",
      message: "Give every Plugin its own id.",
    })
    expect(
      parsePluginServerManifestContract({
        ...validPluginServerManifestFixture,
        pluginServerId: "example",
      }).issues[0]?.path
    ).toBe("pluginServerId")
  })

  it("requires matchers, except on a probe Plugin", () => {
    const { matchers, ...unmatched } = examplePlugin
    const probe = { ...unmatched, matchStrategy: "probe" }
    const message = "Declare matchers, unless matchStrategy is probe."
    expect(parsePlugins(probe).ok).toBe(true)
    expect(readIssue(unmatched)).toEqual({ path: "plugins.0", message })
    expect(readIssue({ ...probe, matchers })).toEqual({
      path: "plugins.0",
      message,
    })
  })

  it("checks the icon path without its case, query and fragment", () => {
    const accepts = (iconUrl: string) =>
      parsePlugins({ ...examplePlugin, iconUrl }).ok
    expect(accepts("https://icons.example/mark.PNG?v=2#icon")).toBe(true)
    expect(accepts("https://icons.example/file.jpg?name=mark.png")).toBe(false)
  })

  it("does not route links to a Plugin that is down", () => {
    const down: PluginMetadata = {
      ...examplePlugin,
      status: "down",
      matchStrategy: "probe",
    }
    const manifest = { ...validPluginServerManifestFixture, plugins: [down] }
    expect(
      canPluginServerAttemptUrl(manifest, "https://example.com/film")
    ).toBe(false)
    expect(
      canPluginServerAttemptUrl(manifest, "https://example.com/film", down.id)
    ).toBe(false)
    expect(
      canPluginServerAttemptTarget(
        manifest,
        { kind: "resourceId", resourceId: "file" },
        down.id
      )
    ).toBe(false)
    const findPlugin = (status: PluginMetadata["status"]) =>
      getMatchedPlugin(
        {
          ...validPluginServerManifestFixture,
          plugins: [{ ...examplePlugin, status }],
        },
        "https://example.com/film"
      )?.id
    expect(findPlugin("degraded")).toBe("source")
    expect(findPlugin("down")).toBeUndefined()
  })

  it("round-trips a user proxy credential through the extract request", () => {
    const proxy = { provider: "scrape-do", token: "user-token" }
    const sourceUrl = "https://example.com/file"
    expect(createSourceExtractRequest({ sourceUrl, proxy })).toEqual({
      input: { kind: "source", sourceUrl },
      proxy,
    })
    expect(
      createNodeExtractRequest({ nodeUrl: "https://example.com/node" }).proxy
    ).toBeUndefined()
  })
})
