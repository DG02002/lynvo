import {
  json,
  list,
  optional,
  struct,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"

import { DAY_MS } from "../shared/constants"

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS account_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT, WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS links (
  id TEXT PRIMARY KEY, url TEXT NOT NULL UNIQUE, title TEXT, meta_json TEXT NOT NULL,
  opened_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, expires_at INTEGER,
  card_json TEXT NOT NULL DEFAULT '{"fileCount":0}', files_version INTEGER,
  extraction_state TEXT NOT NULL DEFAULT 'complete' CHECK (extraction_state IN ('queued','running','complete','failed')),
  extraction_error TEXT, extraction_attempts INTEGER NOT NULL DEFAULT 0, pending_attempts INTEGER NOT NULL DEFAULT 0,
  resume_node_id TEXT, extraction_available_at INTEGER, extraction_lease_expires_at INTEGER,
  artwork_json TEXT, cred_ciphertext TEXT, cred_nonce TEXT, cred_key_version INTEGER
) STRICT;
CREATE INDEX IF NOT EXISTS idx_links_created ON links(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_links_queue ON links(extraction_state, extraction_available_at, extraction_lease_expires_at) WHERE extraction_state IN ('queued','running');
CREATE TABLE IF NOT EXISTS link_files (
  link_id TEXT NOT NULL, part INTEGER NOT NULL, files_json TEXT NOT NULL, PRIMARY KEY (link_id, part)
) STRICT;
CREATE TABLE IF NOT EXISTS link_opened (link_id TEXT NOT NULL, url TEXT NOT NULL, PRIMARY KEY (link_id, url)) STRICT;
CREATE TABLE IF NOT EXISTS link_mirrors (
  link_id TEXT NOT NULL, target TEXT NOT NULL, mirrors_json TEXT NOT NULL, expires_at INTEGER, PRIMARY KEY (link_id, target)
) STRICT;
CREATE TABLE IF NOT EXISTS library_usage (links INTEGER NOT NULL, bytes INTEGER NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS plugin_servers (
  id TEXT PRIMARY KEY, base_url TEXT NOT NULL, normalized_base_url TEXT NOT NULL UNIQUE,
  api_key_ciphertext TEXT, api_key_nonce TEXT, api_key_version INTEGER,
  proxy_enabled INTEGER NOT NULL DEFAULT 0 CHECK (proxy_enabled IN (0,1)), manifest TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)), priority INTEGER NOT NULL DEFAULT 0,
  verification_status TEXT NOT NULL DEFAULT 'verified', consecutive_failures INTEGER NOT NULL DEFAULT 0,
  cooldown_until INTEGER, last_verified_at INTEGER, last_manifest_refresh_at INTEGER,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS plugin_domains (
  id TEXT PRIMARY KEY, plugin_server_id TEXT NOT NULL, domain TEXT NOT NULL, plugin_id TEXT NOT NULL,
  cred_ciphertext TEXT, cred_nonce TEXT, cred_key_version INTEGER, UNIQUE(plugin_server_id, domain)
) STRICT;
CREATE TABLE IF NOT EXISTS proxy_providers (
  provider TEXT PRIMARY KEY CHECK (provider = 'scrape-do'), legacy_scope_id TEXT,
  token_ciphertext TEXT, token_nonce TEXT, token_version INTEGER,
  balance_remaining INTEGER, balance_limit INTEGER, balance_checked_at INTEGER, updated_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS remote_commands (
  id TEXT PRIMARY KEY, target_session_id TEXT NOT NULL, target_receiver_id TEXT NOT NULL, payload TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued','claimed','applied','failed')),
  claim_token TEXT, claim_expires_at INTEGER, result_message TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS user_quota (metric_id TEXT NOT NULL, period_id TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (metric_id, period_id)) STRICT, WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS quota_reservations (
  op_id TEXT PRIMARY KEY, day_period TEXT NOT NULL, month_period TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('reserved','consumed','released')), expires_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS sync_log (
  version INTEGER PRIMARY KEY,
  op_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS link_debug_logs (
  link_id TEXT NOT NULL REFERENCES links(id) ON DELETE CASCADE,
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS idx_debug_logs_link ON link_debug_logs(link_id, seq DESC);
CREATE TABLE IF NOT EXISTS revoked_sessions (
  session_id TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS recent_operations (
  op_id TEXT PRIMARY KEY,
  result_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS idx_recent_operations_created ON recent_operations(created_at);
`

export const createAccountTables = (sql: SqlStorage): void => {
  sql.exec(SCHEMA_SQL)
}

interface UserRow {
  readonly data_version: number
  readonly storage_retention_days: number
  readonly range_supported_player_id: string | null
  readonly range_unsupported_player_id: string | null
}

interface LinkRow {
  readonly id: string
  readonly url: string
  readonly title: string | null
  readonly meta_json: string
  readonly opened_at: number | null
  readonly created_at: number
  readonly updated_at: number
  readonly expires_at: number | null
  readonly extraction_state: string
  readonly extraction_error: string | null
  readonly extraction_attempts: number
  readonly extraction_available_at: number | null
  readonly extraction_lease_expires_at: number | null
  readonly cred_ciphertext: string | null
  readonly cred_nonce: string | null
  readonly cred_key_version: number | null
}

type SqlRow = Readonly<Record<string, SqlStorageValue>>

const HYDRATION_QUERIES = {
  user: `SELECT data_version, storage_retention_days, range_supported_player_id, range_unsupported_player_id
    FROM users WHERE id = ?1`,
  links: `SELECT links.id, links.url, links.title, links.meta_json, links.opened_at, links.created_at, links.updated_at,
      links.expires_at, links.extraction_state, links.extraction_error, links.extraction_attempts,
      links.extraction_available_at, links.extraction_lease_expires_at, credential.ciphertext AS cred_ciphertext,
      credential.nonce AS cred_nonce, credential.key_version AS cred_key_version
    FROM links LEFT JOIN saved_link_extraction_credentials AS credential
      ON credential.link_id = links.id AND credential.target_url = links.url
    WHERE links.user_id = ?1`,
  pluginServers: `SELECT id, base_url, normalized_base_url, api_key_ciphertext, api_key_nonce, api_key_version,
      proxy_enabled, manifest, enabled, priority, verification_status, last_verified_at, last_manifest_refresh_at,
      created_at, updated_at
    FROM user_plugin_servers WHERE user_id = ?1 AND credential_status = 'ready'`,
  pluginDomains: `SELECT domains.id, domains.plugin_server_id, domains.domain, domains.plugin_id,
      credential.ciphertext AS cred_ciphertext, credential.nonce AS cred_nonce, credential.key_version AS cred_key_version
    FROM user_plugin_domains AS domains LEFT JOIN user_plugin_credentials AS credential
      ON credential.plugin_domain_id = domains.id
    WHERE domains.user_id = ?1`,
  proxyProviders: `SELECT provider, legacy_plugin_server_id AS legacy_scope_id, token_ciphertext, token_nonce, token_version,
      balance_remaining, balance_limit, balance_checked_at, updated_at
    FROM user_proxy_providers WHERE user_id = ?1`,
  remoteCommands: `SELECT id, target_session_id, target_receiver_id, payload, status, claim_token, claim_expires_at,
      result_message, created_at, expires_at
    FROM remote_commands WHERE user_id = ?1`,
  usage: `SELECT metric_id, period_key AS period_id, used FROM usage_counters
    WHERE owner_key = 'user:' || ?1 AND epoch = (SELECT coalesce(max(epoch), 0) FROM usage_epochs)
      AND period_key IN (strftime('%Y-%m-%d', 'now'), strftime('%Y-%m', 'now'))`,
} as const

export interface AccountCopy {
  readonly user: UserRow
  readonly links: ReadonlyArray<LinkRow>
  readonly tables: ReadonlyArray<{
    readonly name: string
    readonly rows: ReadonlyArray<SqlRow>
  }>
}

export const readAccountFromD1 = async (
  database: D1Database,
  userId: string
): Promise<AccountCopy | null> => {
  const query = (sql: string) => database.prepare(sql).bind(userId)
  const [user, links, servers, domains, proxies, commands, usage] =
    await database.batch([
      query(HYDRATION_QUERIES.user),
      query(HYDRATION_QUERIES.links),
      query(HYDRATION_QUERIES.pluginServers),
      query(HYDRATION_QUERIES.pluginDomains),
      query(HYDRATION_QUERIES.proxyProviders),
      query(HYDRATION_QUERIES.remoteCommands),
      query(HYDRATION_QUERIES.usage),
    ])
  const [userRow] = user.results as Array<UserRow>
  if (!userRow) {
    return null
  }
  return {
    user: userRow,
    links: links.results as Array<LinkRow>,
    tables: [
      { name: "plugin_servers", rows: servers.results as Array<SqlRow> },
      { name: "plugin_domains", rows: domains.results as Array<SqlRow> },
      { name: "proxy_providers", rows: proxies.results as Array<SqlRow> },
      { name: "remote_commands", rows: commands.results as Array<SqlRow> },
      { name: "user_quota", rows: usage.results as Array<SqlRow> },
    ],
  }
}

const insertRow = (sql: SqlStorage, table: string, row: SqlRow): void => {
  const columns = Object.keys(row)
  sql.exec(
    `INSERT OR IGNORE INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
    ...Object.values(row)
  )
}

const debugLogSchema = struct({ debugLog: optional(list(json)) })

export const splitDebugLog = (
  metaJson: string
): { metaJson: string; entries: ReadonlyArray<string> } => {
  try {
    const metadata: unknown = JSON.parse(metaJson)
    const decoded = debugLogSchema.decode(metadata)
    if (!decoded.ok || !decoded.success.debugLog) {
      return { metaJson, entries: [] }
    }
    return {
      metaJson: JSON.stringify(
        Object.assign({}, metadata, { debugLog: undefined })
      ),
      entries: decoded.success.debugLog.map((entry) => JSON.stringify(entry)),
    }
  } catch {
    return { metaJson, entries: [] }
  }
}

export const writeMeta = (
  sql: SqlStorage,
  key: string,
  value: string | number
): void => {
  sql.exec(
    "INSERT INTO account_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    key,
    String(value)
  )
}

export const readMeta = (sql: SqlStorage, key: string): string | undefined =>
  sql
    .exec<{ value: string }>(
      "SELECT value FROM account_meta WHERE key = ?",
      key
    )
    .toArray()[0]?.value

export const storeAccountCopy = (
  storage: DurableObjectStorage,
  copy: AccountCopy,
  { userId, now }: { readonly userId: string; readonly now: number }
): void => {
  const { sql } = storage
  storage.transactionSync(() => {
    createAccountTables(sql)
    for (const link of copy.links) {
      const { metaJson, entries } = splitDebugLog(link.meta_json)
      insertRow(sql, "links", {
        ...link,
        meta_json: metaJson,
        expires_at:
          link.expires_at ??
          link.created_at + copy.user.storage_retention_days * DAY_MS,
      })
      for (const entry of entries) {
        sql.exec(
          "INSERT INTO link_debug_logs (link_id, entry_json, created_at) VALUES (?, ?, ?)",
          link.id,
          entry,
          link.updated_at
        )
      }
    }
    for (const table of copy.tables) {
      for (const row of table.rows) {
        insertRow(sql, table.name, row)
      }
    }
    writeMeta(sql, "user_id", userId)
    writeMeta(sql, "data_version", copy.user.data_version)
    writeMeta(sql, "storage_retention_days", copy.user.storage_retention_days)
    if (copy.user.range_supported_player_id) {
      writeMeta(
        sql,
        "range_supported_player_id",
        copy.user.range_supported_player_id
      )
    }
    if (copy.user.range_unsupported_player_id) {
      writeMeta(
        sql,
        "range_unsupported_player_id",
        copy.user.range_unsupported_player_id
      )
    }
    writeMeta(sql, "migrated_from_d1_at", now)
  })
}
