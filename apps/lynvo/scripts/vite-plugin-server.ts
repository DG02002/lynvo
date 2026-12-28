import { readFile } from "node:fs/promises"
import path from "node:path"
import { parseEnv } from "node:util"

import { loadAndParseConfig } from "@cloudflare/config"
import type { PluginConfig } from "@cloudflare/vite-plugin"

const PLUGIN_SERVER_DIRECTORY = path.resolve(
  import.meta.dirname,
  "../../lynvo-plugin-server"
)

type AuxiliaryWorkers = NonNullable<PluginConfig["auxiliaryWorkers"]>

const readLocalSecrets = async (): Promise<
  Readonly<Record<string, string | undefined>>
> => {
  try {
    return parseEnv(
      await readFile(path.join(PLUGIN_SERVER_DIRECTORY, ".dev.vars"), "utf8")
    )
  } catch {
    return {}
  }
}

export const loadLocalPluginServer = async (): Promise<AuxiliaryWorkers> => {
  const [secrets, { config }] = await Promise.all([
    readLocalSecrets(),
    loadAndParseConfig(
      path.join(PLUGIN_SERVER_DIRECTORY, "cloudflare.config.ts"),
      { isPreview: false, mode: "development" }
    ),
  ])
  const { worker } = config
  if (!worker) {
    throw new Error("The Lynvo Plugin Server config defines no Worker.")
  }
  const env = Object.fromEntries(
    Object.entries(worker.env ?? {}).map(([name, binding]) => [
      name,
      binding.type === "secret"
        ? { type: "text" as const, value: secrets[name] ?? "" }
        : binding,
    ])
  )
  return [{ config: { ...worker, env }, devOnly: true }]
}
