import {
  canPluginServerAttemptUrl,
  createSourceExtractRequest,
  validatePluginServerManifestContract,
} from "@dg02002/lynvo-plugin-server-protocol"
import { afterEach, describe, expect, it, vi } from "vitest"

import { BHADOO_FALLBACK_PATH } from "../src/constants"
import {
  LYNVO_PLUGIN_CATALOG,
  createLynvoPluginServerManifest,
  discoverLynvoPlugin,
  extractWithLynvoPlugin,
  findLynvoPlugin,
} from "../src/plugin-catalog"

describe("Lynvo plugin catalog", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("generates manifest plugin metadata and dispatch from one catalog", () => {
    const manifest = createLynvoPluginServerManifest("https://lynvo.example")

    expect(manifest.plugins.map((plugin) => plugin.id)).toEqual(
      LYNVO_PLUGIN_CATALOG.map((plugin) => plugin.id)
    )
    expect(
      findLynvoPlugin(
        "https://drive.example/0:/Collections/",
        "bhadoo-google-drive-index"
      )?.id
    ).toBe("bhadoo-google-drive-index")
    expect(
      findLynvoPlugin("https://index.example/Collections/", "onedrive-index")
        ?.id
    ).toBe("onedrive-index")
    expect(
      findLynvoPlugin("https://drive.google.com/file/d/1AbCdEfGh123/view")?.id
    ).toBe("google-drive-public-files")
    expect(
      findLynvoPlugin("https://drive.google.com/drive/folders/1AbCdEfGh123")?.id
    ).toBe("google-drive-public-files")
    expect(
      findLynvoPlugin("https://index.example/fallback?id=encoded-folder-token")
        ?.id
    ).toBe("bhadoo-google-drive-index")
    expect(
      findLynvoPlugin(
        "https://bucket.r2.cloudflarestorage.com/media/example-video.mkv"
      )?.id
    ).toBe("direct-media")
  })

  it("publishes the probe Plugins without matchers", () => {
    const manifest = createLynvoPluginServerManifest("https://lynvo.example")
    const probes = manifest.plugins.filter(
      ({ matchStrategy }) => matchStrategy === "probe"
    )

    expect(probes.map(({ id }) => id)).toEqual([
      "direct-media",
      "onedrive-index",
    ])
    expect(probes.every(({ matchers }) => matchers === undefined)).toBe(true)
    expect(validatePluginServerManifestContract(manifest)).toEqual({
      ok: true,
      issues: [],
    })
  })

  it("uses product copy when no requested Plugin matches", async () => {
    await expect(
      extractWithLynvoPlugin(
        createSourceExtractRequest({
          sourceUrl: "https://media.example/video.mkv",
          pluginId: "missing-plugin",
        }),
        { kind: "url", url: "https://media.example/video.mkv" }
      )
    ).rejects.toMatchObject({
      code: "UNSUPPORTED_URL",
      message: "No Plugin matches this link.",
    })
  })

  it("publishes exactly the static plugin matchers with no catch-all", () => {
    const manifest = createLynvoPluginServerManifest("https://lynvo.example")

    const matchers = manifest.plugins.flatMap((plugin) => plugin.matchers ?? [])

    expect(matchers).toEqual([
      {
        hosts: ["drive.example.invalid"],
        hostPatterns: ["*"],
        pathPatterns: ["/0:/**", BHADOO_FALLBACK_PATH],
        schemes: ["https"],
      },
      {
        hosts: ["drive.google.com"],
        pathPatterns: ["/file/d/**", "/drive/folders/**"],
        schemes: ["https"],
      },
    ])

    for (const matcher of matchers) {
      const isCatchAll =
        (matcher.hostPatterns?.includes("*") ?? false) &&
        (matcher.pathPatterns ?? ["/**"]).includes("/**")
      expect(isCatchAll).toBe(false)
    }
  })

  it("keeps OneDrive index URLs eligible for a probe attempt", () => {
    const manifest = createLynvoPluginServerManifest("https://lynvo.example")

    expect(
      canPluginServerAttemptUrl(
        manifest,
        "https://index.example/MEDIA/TV/Sample-Show/"
      )
    ).toBe(true)
  })

  it("omits source icons when no public asset origin is configured", () => {
    expect(
      createLynvoPluginServerManifest().plugins.every(
        ({ iconUrl }) => iconUrl === undefined
      )
    ).toBe(true)
  })

  it("discovers a OneDrive index from its upstream repository link", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            '<html><a href="https://github.com/spencerwooo/onedrive-vercel-index">GitHub</a></html>',
            { status: 200 }
          )
        )
    )

    await expect(
      discoverLynvoPlugin("https://unknown.example/MEDIA/TV/Sample-Show/")
    ).resolves.toBe("onedrive-index")
  })

  it("does not import application implementation modules", () => {
    const sourceModules = import.meta.glob("../src/**/*.ts", {
      query: "?raw",
      import: "default",
      eager: true,
    })
    for (const sourceText of Object.values(sourceModules)) {
      expect(sourceText).not.toContain("apps/lynvo")
      expect(sourceText).not.toContain('from "~/')
    }
  })
})
