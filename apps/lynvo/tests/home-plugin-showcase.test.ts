import { existsSync } from "node:fs"
import { resolve } from "node:path"

import { describe, expect, it } from "vitest"

import { HOME_PLUGIN_SHOWCASE } from "~/features/site/home/home-sections"

import { LYNVO_PLUGIN_CATALOG } from "../../lynvo-plugin-server/src/plugin-catalog"

const APP_ASSET_PREFIX = "/lynvo-plugin-server-assets"

const activeCatalogPlugins = LYNVO_PLUGIN_CATALOG.filter(
  (plugin) => plugin.status === "active"
)

describe("home Plugin showcase", () => {
  it("matches the active Lynvo Plugin catalog in order", () => {
    expect(
      HOME_PLUGIN_SHOWCASE.map((plugin) => ({
        id: plugin.id,
        displayName: plugin.displayName,
        iconPath: plugin.iconPath,
      }))
    ).toEqual(
      activeCatalogPlugins.map((plugin) => ({
        id: plugin.id,
        displayName: plugin.displayName,
        iconPath: `${APP_ASSET_PREFIX}${plugin.iconPath}`,
      }))
    )
  })

  it("points each logo at a file the app publishes", () => {
    const publicDirectory = resolve(import.meta.dirname, "../public")
    for (const plugin of HOME_PLUGIN_SHOWCASE) {
      expect(
        existsSync(resolve(publicDirectory, plugin.iconPath.slice(1)))
      ).toBe(true)
    }
  })
})
