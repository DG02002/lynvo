import { readBoundedResponseText } from "@dg02002/lynvo-plugin-server-protocol"
import {
  flag,
  numeric,
  struct,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

import type { ProxyProviderState } from "~/lib/api-contracts"

import {
  DOCS_SEED_PROXY_BALANCE,
  DOCS_SEED_PROXY_KEY,
} from "../shared/docs-seed-constants"
import type { AccountStore, Versioned } from "./account-store"
import { isDevelopmentAuthEnabled } from "./auth"
import { proxyProviderScope, seal, unseal } from "./crypto"
import { failure } from "./failure"

const PROVIDER = "scrape-do"
const INFO_URL = "https://api.scrape.do/info"
const INFO_LIMIT_BYTES = 16 * 1024
const INFO_TIMEOUT_MS = 10_000
const UNAVAILABLE_MESSAGE =
  "Scrape.do account information is unavailable. Try again."

const PROXY_BALANCE_REFRESH_MS = 6 * 60 * 60 * 1000

const accountInfoSchema = struct({
  IsActive: flag,
  RemainingMonthlyRequest: numeric,
  MaxMonthlyRequest: numeric,
})

interface Balance {
  readonly remaining: number
  readonly limit: number
}

interface ProxyRow {
  readonly [column: string]: SqlStorageValue
  readonly legacy_scope_id: string | null
  readonly token_ciphertext: string | null
  readonly token_nonce: string | null
  readonly token_version: number | null
  readonly balance_remaining: number | null
  readonly balance_limit: number | null
  readonly balance_checked_at: number | null
}

const decodeAccountInfo = (body: string) => {
  try {
    return accountInfoSchema.decode(JSON.parse(body))
  } catch {
    return undefined
  }
}

const readScrapeDoBalance = async (token: string): Promise<Balance> => {
  let response: Response
  let body: string
  try {
    response = await fetch(`${INFO_URL}?token=${encodeURIComponent(token)}`, {
      headers: { Accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(INFO_TIMEOUT_MS),
    })
    body = await readBoundedResponseText(response, {
      maximumResponseBytes: INFO_LIMIT_BYTES,
    })
  } catch {
    throw failure("ProxyProviderError", UNAVAILABLE_MESSAGE)
  }
  if (response.status === 401 || response.status === 403) {
    throw failure("ProxyProviderError", "Scrape.do rejected this API token.")
  }
  if (!response.ok) {
    throw failure("ProxyProviderError", UNAVAILABLE_MESSAGE)
  }
  const decoded = decodeAccountInfo(body)
  if (!decoded?.ok) {
    throw failure(
      "ProxyProviderError",
      "Scrape.do returned an unrecognized response."
    )
  }
  if (!decoded.success.IsActive) {
    throw failure(
      "ProxyProviderError",
      "This Scrape.do subscription is not active."
    )
  }
  return {
    remaining: decoded.success.RemainingMonthlyRequest,
    limit: decoded.success.MaxMonthlyRequest,
  }
}

export class ProxyKeys {
  private readonly store: AccountStore
  private readonly env: Env

  constructor(store: AccountStore, env: Env) {
    this.store = store
    this.env = env
  }

  state = (): ProxyProviderState => {
    const row = this.row()
    return {
      provider: PROVIDER,
      hasKey: Boolean(row?.token_ciphertext),
      balanceRemaining: row?.balance_remaining ?? null,
      balanceLimit: row?.balance_limit ?? null,
      balanceCheckedAt: row?.balance_checked_at ?? null,
    }
  }

  readToken = async (): Promise<string | undefined> => {
    const row = this.row()
    if (
      !row?.token_ciphertext ||
      !row.token_nonce ||
      row.token_version === null
    ) {
      return undefined
    }
    try {
      return await unseal(
        this.env.PLUGIN_CREDENTIAL_ENCRYPTION_KEY,
        proxyProviderScope(this.store.userId, row.legacy_scope_id),
        {
          ciphertext: row.token_ciphertext,
          nonce: row.token_nonce,
          keyVersion: row.token_version,
        }
      )
    } catch {
      throw failure(
        "ProxyProviderError",
        "The saved proxy key can’t be read. Save it again."
      )
    }
  }

  save = async (
    requestedToken: string
  ): Promise<Versioned<{ remaining: number | null; limit: number | null }>> => {
    const token = requestedToken.trim()
    if (!token) {
      return this.store.mutate(() => {
        this.store.sql.exec("DELETE FROM proxy_providers")
        return {
          op: { kind: "settings", scope: "proxy" },
          result: { remaining: null, limit: null },
        }
      })
    }
    const balance = await this.readBalance(token)
    const sealed = await seal(
      this.env.PLUGIN_CREDENTIAL_ENCRYPTION_KEY,
      proxyProviderScope(this.store.userId, null),
      token
    )
    return this.store.mutate(() => {
      const now = this.store.now()
      this.store.sql.exec(
        `INSERT OR REPLACE INTO proxy_providers (provider, legacy_scope_id, token_ciphertext, token_nonce, token_version,
           balance_remaining, balance_limit, balance_checked_at, updated_at) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
        PROVIDER,
        sealed.ciphertext,
        sealed.nonce,
        sealed.keyVersion,
        balance.remaining,
        balance.limit,
        now,
        now
      )
      return { op: { kind: "settings", scope: "proxy" }, result: balance }
    })
  }

  refreshBalance = async (): Promise<
    Versioned<Balance & { readonly checkedAt: number }>
  > => {
    const token = await this.readToken()
    if (!token) {
      throw failure(
        "ProxyProviderError",
        "Save a proxy key before refreshing its balance."
      )
    }
    const checkedAt = this.store.now()
    this.store.sql.exec("UPDATE proxy_providers SET updated_at = ?", checkedAt)
    const balance = await this.readBalance(token)
    return this.store.mutate(() => {
      this.store.sql.exec(
        "UPDATE proxy_providers SET balance_remaining = ?, balance_limit = ?, balance_checked_at = ?",
        balance.remaining,
        balance.limit,
        checkedAt
      )
      return {
        op: { kind: "settings", scope: "proxy" },
        result: { ...balance, checkedAt },
      }
    })
  }

  nextRefresh = (): number | null =>
    this.store.sql
      .exec<{ due: number | null }>(
        "SELECT min(max(coalesce(balance_checked_at, 0), updated_at) + ?) AS due FROM proxy_providers WHERE token_ciphertext IS NOT NULL",
        PROXY_BALANCE_REFRESH_MS
      )
      .one().due

  private row = (): ProxyRow | undefined =>
    this.store.sql.exec<ProxyRow>("SELECT * FROM proxy_providers").toArray()[0]

  private readBalance = async (token: string): Promise<Balance> =>
    import.meta.env.DEV &&
    isDevelopmentAuthEnabled(this.env) &&
    token === DOCS_SEED_PROXY_KEY
      ? DOCS_SEED_PROXY_BALANCE
      : await readScrapeDoBalance(token)
}
