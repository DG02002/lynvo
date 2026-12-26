import { createHmac } from "node:crypto"
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"

import { cloudflare } from "@cloudflare/vite-plugin"
import { Miniflare } from "miniflare"
import { preview } from "vite"

import {
  E2E_PORT,
  E2E_SESSION_FILE,
  E2E_STATE_DIRECTORY,
  E2E_USERS,
} from "../tests/e2e/environment.ts"

type Database = Awaited<ReturnType<Miniflare["getD1Database"]>>

const DATABASE_ID = "73b57c79-ae21-4da3-b531-0966a21041c1"
const SESSION_LIFETIME_MS = 24 * 60 * 60 * 1000
const APP_DIRECTORY = path.resolve(import.meta.dirname, "..")

const createSecret = (): string =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64")

const secrets = {
  GOOGLE_CLIENT_ID: "e2e-client",
  GOOGLE_CLIENT_SECRET: createSecret(),
  PLUGIN_CREDENTIAL_ENCRYPTION_KEY: createSecret(),
  MANAGED_PLUGIN_SERVER_API_KEY: createSecret(),
  SESSION_SIGNING_KEY: createSecret(),
}

const readMigrations = async (): Promise<ReadonlyArray<string>> => {
  const directory = path.join(APP_DIRECTORY, "migrations")
  const names = await readdir(directory)
  return await Promise.all(
    names.toSorted().map((name) => readFile(path.join(directory, name), "utf8"))
  )
}

const applyMigrations = async (database: Database): Promise<void> => {
  const migrations = await readMigrations()
  const statements = migrations
    .join("\n")
    .replaceAll(/--.*$/gm, "")
    .split(";")
    .flatMap((statement) =>
      statement.trim() ? [database.prepare(statement)] : []
    )
  await database.batch(statements)
}

const addUser = async (database: Database, userId: string): Promise<string> => {
  const now = Date.now()
  const sessionId = `session-${userId}`
  const expiresAt = now + SESSION_LIFETIME_MS
  await database.batch([
    database
      .prepare(
        "INSERT INTO users (id, google_subject, email, data_version, created_at) VALUES (?1, ?1, ?2, 1, ?3)"
      )
      .bind(userId, `${userId}@example.com`, now),
    database
      .prepare(
        "INSERT INTO sessions (id, user_id, created_at, last_seen_at, expires_at, device_name) VALUES (?1, ?2, ?3, ?3, ?4, 'Test browser')"
      )
      .bind(sessionId, userId, now, expiresAt),
  ])
  const payload = `${sessionId}.${userId}.${expiresAt}`
  const signature = createHmac("sha256", secrets.SESSION_SIGNING_KEY)
    .update(payload)
    .digest("base64url")
  return `${payload}.${signature}`
}

const prepareDatabase = async (): Promise<void> => {
  const miniflare = new Miniflare({
    resourcePersistencePath: path.join(E2E_STATE_DIRECTORY, "v3"),
    workers: [
      {
        config: {
          name: "seed",
          compatibilityDate: "2026-12-24",
          manifest: {
            mainModule: "seed.mjs",
            modulesRoot: APP_DIRECTORY,
            modules: {
              "seed.mjs": { type: "esm", contents: "export default {}" },
            },
          },
          env: { DB: { type: "d1", id: DATABASE_ID } },
          exports: {},
        },
      },
    ],
  })
  const database = await miniflare.getD1Database("DB")
  await applyMigrations(database)
  const cookies = await Promise.all(
    E2E_USERS.map(
      async (userId) => [userId, await addUser(database, userId)] as const
    )
  )
  await writeFile(E2E_SESSION_FILE, JSON.stringify(Object.fromEntries(cookies)))
  await miniflare.dispose()
}

await rm(E2E_STATE_DIRECTORY, { recursive: true, force: true })
await mkdir(E2E_STATE_DIRECTORY, { recursive: true })
await writeFile(
  path.join(E2E_STATE_DIRECTORY, ".dev.vars"),
  Object.entries(secrets)
    .map(([name, value]) => `${name}="${value}"`)
    .join("\n")
)
await prepareDatabase()
await preview({
  configFile: false,
  root: APP_DIRECTORY,
  envDir: E2E_STATE_DIRECTORY,
  plugins: [cloudflare({ persistState: { path: E2E_STATE_DIRECTORY } })],
  preview: { port: E2E_PORT, strictPort: true },
})
