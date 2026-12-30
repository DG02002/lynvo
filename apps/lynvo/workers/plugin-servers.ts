import { parsePluginServerManifestContract } from "@dg02002/lynvo-plugin-server-protocol"
import type { PluginServerManifest } from "@dg02002/lynvo-plugin-server-protocol"
import { isLynvoPluginServerId } from "~shared/constants"
import { readPluginServerAddress } from "~shared/plugin-server-address"
import type { PluginServerUsage } from "~shared/usage-contracts"

import type {
  CreatePluginDomainPayload,
  PluginDomainList,
  PluginServerList,
  SetCredentialPayload,
} from "~/lib/api-contracts"
import {
  normalizePluginDomain,
  parsePluginDomainInput,
} from "~/lib/plugin-domain"
import { serializeHttpBasicCredential } from "~/lib/plugins/http-basic-credential"

import type { AccountStore, Versioned } from "./account-store"
import {
  pluginDomainScope,
  pluginServerScope,
  randomId,
  seal,
  unseal,
} from "./crypto"
import type { SealedSecret } from "./crypto"
import { failure } from "./failure"
import {
  PluginServerClient,
  PluginServerClientError,
} from "./plugin-server-client"

const isWithinDomain = (hostname: string, domain: string): boolean => {
  const site = domain.replace(/^www\./, "")
  return hostname === site || hostname.endsWith(`.${site}`)
}

const SERVER_LIMIT = 5
const USAGE_CONCURRENCY = 3
const FAILURES_BEFORE_COOLDOWN = 3
const COOLDOWN_BASE_MS = 30_000
const COOLDOWN_LIMIT_MS = 60 * 60 * 1000

export const MANIFEST_REFRESH_MS = 6 * 60 * 60 * 1000
export const MANIFEST_RETRY_MS = 60 * 60 * 1000

export interface PluginServerRow {
  readonly [column: string]: SqlStorageValue
  readonly id: string
  readonly base_url: string
  readonly api_key_ciphertext: string | null
  readonly api_key_nonce: string | null
  readonly api_key_version: number | null
  readonly proxy_enabled: number
  readonly manifest: string
  readonly enabled: number
  readonly priority: number
  readonly verification_status: string
  readonly consecutive_failures: number
  readonly cooldown_until: number | null
  readonly last_verified_at: number | null
  readonly last_manifest_refresh_at: number | null
  readonly created_at: number
  readonly updated_at: number
}

export interface PluginDomainRow {
  readonly [column: string]: SqlStorageValue
  readonly id: string
  readonly plugin_server_id: string
  readonly domain: string
  readonly plugin_id: string
  readonly cred_ciphertext: string | null
  readonly cred_nonce: string | null
  readonly cred_key_version: number | null
}

const manifests = new Map<string, PluginServerManifest | undefined>()
const MANIFEST_CACHE_LIMIT = 64

export const readManifest = (
  value: string
): PluginServerManifest | undefined => {
  if (manifests.has(value)) {
    return manifests.get(value)
  }
  let manifest: PluginServerManifest | undefined
  try {
    const parsed = parsePluginServerManifestContract(JSON.parse(value))
    manifest = parsed.ok ? parsed.value : undefined
  } catch {
    manifest = undefined
  }
  if (manifests.size >= MANIFEST_CACHE_LIMIT) {
    manifests.clear()
  }
  manifests.set(value, manifest)
  return manifest
}

const checkAddress = (requestedUrl: string, apiKey: string): string => {
  const address = readPluginServerAddress(requestedUrl, {
    allowLocal: import.meta.env.DEV,
  })
  if (!address.ok) {
    throw failure("PluginServerRegistrationError", address.problem)
  }
  if (address.requiresApiKey && !apiKey.trim()) {
    throw failure(
      "PluginServerRegistrationError",
      "Enter the Plugin Server API key."
    )
  }
  return address.baseUrl
}

type CheckStep = "manifest" | "verify" | "usage"

const checkFailure = (error: unknown, step: CheckStep) => {
  if (!(error instanceof PluginServerClientError)) {
    return `Plugin Server ${step} request failed.`
  }
  if (error.code === "TEMPORARY_FAILURE" && !error.status) {
    return "The Plugin Server didn’t answer. Check that it’s running and that its URL is correct."
  }
  if (step !== "manifest" && error.status === 401) {
    return "API key verification failed."
  }
  if (step === "usage" && error.status) {
    return `Plugin Server usage verification failed with HTTP ${error.status}.`
  }
  return step === "manifest"
    ? "Plugin Server Manifest does not match protocol v2."
    : `Plugin Server ${step} response does not match protocol v2.`
}

const runCheck = async <Value>(
  step: CheckStep,
  run: () => Promise<Value>
): Promise<Value> => {
  try {
    return await run()
  } catch (error) {
    throw failure("PluginServerRegistrationError", checkFailure(error, step))
  }
}

const checkPluginServer = async (
  baseUrl: string,
  apiKey: string
): Promise<string> => {
  const client = new PluginServerClient(baseUrl)
  const [manifest] = await Promise.all([
    runCheck("manifest", () => client.getManifest()),
    runCheck("verify", () => client.verify({ apiKey })),
    runCheck("usage", () => client.getUsage({ apiKey })),
  ])
  return JSON.stringify(manifest)
}

const mapWithLimit = async <Input, Output>(
  inputs: ReadonlyArray<Input>,
  limit: number,
  run: (input: Input) => Promise<Output>
): Promise<Array<Output>> => {
  const outputs: Array<Output> = []
  let nextIndex = 0
  const work = async (): Promise<void> => {
    const index = nextIndex
    nextIndex += 1
    if (index < inputs.length) {
      outputs[index] = await run(inputs[index])
      await work()
    }
  }
  await Promise.all(Array.from({ length: limit }, work))
  return outputs
}

export class PluginRegistry {
  private readonly store: AccountStore
  private readonly env: Env

  constructor(store: AccountStore, env: Env) {
    this.store = store
    this.env = env
  }

  servers = (): Array<PluginServerRow> =>
    this.store.sql
      .exec<PluginServerRow>(
        "SELECT * FROM plugin_servers ORDER BY priority DESC, created_at"
      )
      .toArray()

  usableServers = (): Array<PluginServerRow> => {
    const now = this.store.now()
    return this.servers().filter(
      (server) =>
        server.enabled === 1 &&
        server.verification_status === "verified" &&
        (server.cooldown_until === null || server.cooldown_until <= now)
    )
  }

  list = (): PluginServerList =>
    this.servers().map((row) => ({
      id: row.id,
      userId: this.store.userId,
      baseUrl: row.base_url,
      manifest: row.manifest,
      enabled: row.enabled === 1,
      priority: row.priority,
      verificationStatus: row.verification_status,
      proxyEnabled: row.proxy_enabled === 1,
      lastVerifiedAt: row.last_verified_at,
      lastManifestRefreshAt: row.last_manifest_refresh_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }))

  apiKey = async (row: PluginServerRow): Promise<string> => {
    if (
      !row.api_key_ciphertext ||
      !row.api_key_nonce ||
      row.api_key_version === null
    ) {
      throw failure(
        "CredentialVaultError",
        "The saved Plugin Server key is unavailable."
      )
    }
    try {
      return await unseal(
        this.env.PLUGIN_CREDENTIAL_ENCRYPTION_KEY,
        pluginServerScope(this.store.userId, row.id),
        {
          ciphertext: row.api_key_ciphertext,
          nonce: row.api_key_nonce,
          keyVersion: row.api_key_version,
        }
      )
    } catch {
      throw failure(
        "CredentialVaultError",
        "The saved Plugin Server key is unavailable."
      )
    }
  }

  register = async (
    requestedUrl: string,
    apiKey: string
  ): Promise<Versioned<{ id: string }>> => {
    const baseUrl = checkAddress(requestedUrl, apiKey)
    this.assertRoomFor(baseUrl)
    const manifest = await checkPluginServer(baseUrl, apiKey)
    const id = randomId()
    const sealed = await seal(
      this.env.PLUGIN_CREDENTIAL_ENCRYPTION_KEY,
      pluginServerScope(this.store.userId, id),
      apiKey
    )
    const outcome = this.store.mutate(() => {
      this.assertRoomFor(baseUrl)
      const now = this.store.now()
      this.store.sql.exec(
        `INSERT INTO plugin_servers (id, base_url, normalized_base_url, api_key_ciphertext, api_key_nonce, api_key_version,
           manifest, last_verified_at, last_manifest_refresh_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        baseUrl,
        baseUrl,
        sealed.ciphertext,
        sealed.nonce,
        sealed.keyVersion,
        manifest,
        now,
        now,
        now,
        now
      )
      return {
        op: { kind: "settings", scope: "plugins" },
        result: { id },
      }
    })
    await this.env.DB.prepare(
      "INSERT OR REPLACE INTO custom_server_refresh_index (server_id, user_id, next_refresh_at) VALUES (?1, ?2, ?3)"
    )
      .bind(id, this.store.userId, this.store.now() + MANIFEST_REFRESH_MS)
      .run()
    return outcome
  }

  setFlag = (
    id: string,
    column: "enabled" | "proxy_enabled",
    value: boolean
  ): Versioned<undefined> => {
    this.require(id)
    return this.changePlugins(() => {
      this.store.sql.exec(
        `UPDATE plugin_servers SET ${column} = ?, updated_at = ? WHERE id = ?`,
        value ? 1 : 0,
        this.store.now(),
        id
      )
    })
  }

  refresh = async (id: string): Promise<Versioned<undefined>> => {
    const row = this.require(id)
    let manifest: string
    try {
      manifest = await checkPluginServer(row.base_url, await this.apiKey(row))
    } catch (error) {
      this.markDown(id)
      throw error
    }
    return this.changePlugins(() => {
      const now = this.store.now()
      this.store.sql.exec(
        `UPDATE plugin_servers SET manifest = ?, verification_status = 'verified', consecutive_failures = 0,
           cooldown_until = NULL, last_verified_at = ?, last_manifest_refresh_at = ?, updated_at = ? WHERE id = ?`,
        manifest,
        now,
        now,
        now,
        id
      )
    })
  }

  remove = async (id: string): Promise<Versioned<undefined>> => {
    this.require(id)
    const outcome = this.changePlugins(() => {
      this.store.sql.exec(
        "DELETE FROM plugin_domains WHERE plugin_server_id = ?",
        id
      )
      this.store.sql.exec("DELETE FROM plugin_servers WHERE id = ?", id)
    })
    await this.env.DB.prepare(
      "DELETE FROM custom_server_refresh_index WHERE server_id = ?1"
    )
      .bind(id)
      .run()
    return outcome
  }

  recordTransportFailure = (id: string): void => {
    const row = this.find(id)
    if (!row) {
      return
    }
    const failures = row.consecutive_failures + 1
    const cooldown =
      failures < FAILURES_BEFORE_COOLDOWN
        ? null
        : this.store.now() +
          Math.min(
            COOLDOWN_LIMIT_MS,
            COOLDOWN_BASE_MS * 2 ** (failures - FAILURES_BEFORE_COOLDOWN)
          )
    this.store.sql.exec(
      "UPDATE plugin_servers SET consecutive_failures = ?, cooldown_until = ? WHERE id = ?",
      failures,
      cooldown,
      id
    )
  }

  recordSuccess = (id: string): void => {
    this.store.sql.exec(
      "UPDATE plugin_servers SET consecutive_failures = 0, cooldown_until = NULL WHERE id = ? AND consecutive_failures > 0",
      id
    )
  }

  usage = async (): Promise<Array<PluginServerUsage>> =>
    await mapWithLimit(
      this.servers().filter((server) => server.enabled === 1),
      USAGE_CONCURRENCY,
      this.serverUsage
    )

  domains = (): PluginDomainList =>
    this.store.sql
      .exec<PluginDomainRow>("SELECT * FROM plugin_domains ORDER BY domain")
      .toArray()
      .map((row) => ({
        id: row.id,
        userId: this.store.userId,
        pluginServerId: row.plugin_server_id,
        domain: row.domain,
        pluginId: row.plugin_id,
        hasCredential: row.cred_ciphertext !== null,
      }))

  findDomain = (
    pluginServerId: string,
    domain: string
  ): PluginDomainRow | undefined =>
    this.store.sql
      .exec<PluginDomainRow>(
        "SELECT * FROM plugin_domains WHERE plugin_server_id = ? AND domain = ?",
        pluginServerId,
        domain
      )
      .toArray()[0]

  matchDomain = (
    pluginServerId: string,
    hostname: string
  ): PluginDomainRow | undefined =>
    this.store.sql
      .exec<PluginDomainRow>(
        "SELECT * FROM plugin_domains WHERE plugin_server_id = ? ORDER BY length(domain) DESC",
        pluginServerId
      )
      .toArray()
      .find(({ domain }) => isWithinDomain(hostname, domain))

  domainCredential = async (
    row: PluginDomainRow
  ): Promise<string | undefined> => {
    if (
      !row.cred_ciphertext ||
      !row.cred_nonce ||
      row.cred_key_version === null
    ) {
      return undefined
    }
    return await unseal(
      this.env.PLUGIN_CREDENTIAL_ENCRYPTION_KEY,
      this.domainScope(row),
      {
        ciphertext: row.cred_ciphertext,
        nonce: row.cred_nonce,
        keyVersion: row.cred_key_version,
      }
    )
  }

  saveDomain = async (
    input: CreatePluginDomainPayload
  ): Promise<Versioned<undefined>> => {
    if (!isLynvoPluginServerId(input.pluginServerId)) {
      this.require(input.pluginServerId)
    }
    let domain: string
    let parsed: ReturnType<typeof parsePluginDomainInput>
    try {
      parsed = parsePluginDomainInput(input.domain)
      domain = normalizePluginDomain(parsed.url)
    } catch {
      throw failure("ValidationError", "Enter a valid plugin domain")
    }
    const username = input.username || parsed.username
    const password = input.username
      ? input.password
      : parsed.password || input.password
    const target = {
      id: this.findDomain(input.pluginServerId, domain)?.id ?? randomId(),
      plugin_server_id: input.pluginServerId,
      plugin_id: input.pluginId,
      domain,
    }
    const sealed =
      username || password
        ? await this.sealDomain(target, { username, password: password ?? "" })
        : undefined
    return this.changePlugins(() => {
      this.store.sql.exec(
        `INSERT INTO plugin_domains (id, plugin_server_id, domain, plugin_id, cred_ciphertext, cred_nonce, cred_key_version)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(plugin_server_id, domain) DO UPDATE SET
           cred_ciphertext = CASE WHEN ?5 IS NULL AND plugin_id = ?4 THEN cred_ciphertext ELSE ?5 END,
           cred_nonce = CASE WHEN ?5 IS NULL AND plugin_id = ?4 THEN cred_nonce ELSE ?6 END,
           cred_key_version = CASE WHEN ?5 IS NULL AND plugin_id = ?4 THEN cred_key_version ELSE ?7 END,
           plugin_id = ?4`,
        target.id,
        target.plugin_server_id,
        target.domain,
        target.plugin_id,
        sealed?.ciphertext ?? null,
        sealed?.nonce ?? null,
        sealed?.keyVersion ?? null
      )
    })
  }

  setDomainCredential = async (
    id: string,
    input: SetCredentialPayload
  ): Promise<Versioned<undefined>> => {
    const row = this.requireDomain(id)
    if (!input.password) {
      throw failure("ValidationError", "Password is required")
    }
    const sealed = await this.sealDomain(row, input)
    return this.changePlugins(() => {
      this.requireDomain(id)
      this.store.sql.exec(
        "UPDATE plugin_domains SET cred_ciphertext = ?, cred_nonce = ?, cred_key_version = ? WHERE id = ?",
        sealed.ciphertext,
        sealed.nonce,
        sealed.keyVersion,
        id
      )
    })
  }

  removeDomain = (id: string): Versioned<undefined> => {
    this.requireDomain(id)
    return this.changePlugins(() => {
      this.store.sql.exec("DELETE FROM plugin_domains WHERE id = ?", id)
    })
  }

  private serverUsage = async (
    row: PluginServerRow
  ): Promise<PluginServerUsage> => {
    try {
      const { metrics } = await new PluginServerClient(row.base_url).getUsage({
        apiKey: await this.apiKey(row),
      })
      const manifest = readManifest(row.manifest)
      this.markUp(row)
      return {
        pluginServerId: row.id,
        name: manifest?.displayName ?? row.base_url,
        plugins: manifest?.plugins.map((plugin) => ({
          id: plugin.id,
          name: plugin.displayName,
          iconUrl: plugin.iconUrl,
        })),
        metrics: [...metrics],
      }
    } catch (error) {
      return {
        pluginServerId: row.id,
        name: row.base_url,
        metrics: [],
        error: error instanceof Error ? error.message : "Usage is unavailable.",
      }
    }
  }

  private markUp = (row: PluginServerRow): void => {
    if (row.verification_status !== "verified") {
      this.changePlugins(() => {
        this.store.sql.exec(
          "UPDATE plugin_servers SET verification_status = 'verified', consecutive_failures = 0, cooldown_until = NULL, last_verified_at = ? WHERE id = ?",
          this.store.now(),
          row.id
        )
      })
    }
  }

  private markDown = (id: string): void => {
    if (this.find(id)?.verification_status === "verified") {
      this.changePlugins(() => {
        this.store.sql.exec(
          "UPDATE plugin_servers SET verification_status = 'down', updated_at = ? WHERE id = ?",
          this.store.now(),
          id
        )
      })
    }
  }

  private changePlugins = (change: () => void): Versioned<undefined> =>
    this.store.mutate(() => {
      change()
      return {
        op: { kind: "settings", scope: "plugins" },
        result: undefined,
      }
    })

  private assertRoomFor = (baseUrl: string): void => {
    const servers = this.servers()
    if (servers.some((server) => server.base_url === baseUrl)) {
      throw failure(
        "PluginServerRegistrationError",
        "This Plugin Server is already registered."
      )
    }
    if (servers.length >= SERVER_LIMIT) {
      throw failure(
        "PluginServerRegistrationError",
        "You have reached the saved plugin server limit."
      )
    }
  }

  private find = (id: string): PluginServerRow | undefined =>
    this.store.sql
      .exec<PluginServerRow>("SELECT * FROM plugin_servers WHERE id = ?", id)
      .toArray()[0]

  private require = (id: string): PluginServerRow => {
    const row = this.find(id)
    if (!row) {
      throw failure("NotFoundError", "Plugin server not found.")
    }
    return row
  }

  private requireDomain = (id: string): PluginDomainRow => {
    const [row] = this.store.sql
      .exec<PluginDomainRow>("SELECT * FROM plugin_domains WHERE id = ?", id)
      .toArray()
    if (!row) {
      throw failure("NotFoundError", "Plugin domain not found")
    }
    return row
  }

  private domainScope = (
    row: Pick<PluginDomainRow, "plugin_server_id" | "plugin_id" | "domain">
  ): string =>
    pluginDomainScope({
      userId: this.store.userId,
      pluginServerId: row.plugin_server_id,
      pluginId: row.plugin_id,
      domain: row.domain,
    })

  private sealDomain = async (
    row: Pick<PluginDomainRow, "plugin_server_id" | "plugin_id" | "domain">,
    input: { readonly username?: string; readonly password: string }
  ): Promise<SealedSecret> =>
    await seal(
      this.env.PLUGIN_CREDENTIAL_ENCRYPTION_KEY,
      this.domainScope(row),
      input.username
        ? serializeHttpBasicCredential(input.username, input.password)
        : input.password
    )
}
