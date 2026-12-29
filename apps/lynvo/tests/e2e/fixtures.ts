import { readFile } from "node:fs/promises"

import {
  list,
  record,
  struct,
  text,
} from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { test as base } from "playwright/test"
import type { BrowserContext, Page } from "playwright/test"

import { E2E_ORIGIN, E2E_SESSION_FILE } from "./environment.ts"
import type { E2E_USERS } from "./environment.ts"

type E2eUser = (typeof E2E_USERS)[number]

interface Fixtures {
  readonly signIn: (user: E2eUser) => Promise<void>
  readonly problems: ReadonlyArray<string>
}

const sessionsSchema = record(text)
const librarySchema = struct({ links: list(struct({ url: text })) })

const createMeta = (
  files: ReadonlyArray<object>,
  openedUrls: ReadonlyArray<string> = []
): string =>
  JSON.stringify({
    schemaVersion: 3,
    source: {},
    extraction: { extractedLinks: files },
    playback: { openedUrls },
  })

const cookie = { domain: "localhost", path: "/", secure: true } as const

const addSession = async (
  context: BrowserContext,
  user: E2eUser
): Promise<void> => {
  const sessions = sessionsSchema.parse(
    JSON.parse(await readFile(E2E_SESSION_FILE, "utf8"))
  )
  await context.addCookies([
    {
      ...cookie,
      name: "__Host-session",
      value: sessions[user] ?? "",
      httpOnly: true,
      sameSite: "Lax",
    },
    { ...cookie, name: "lynvo_signed_in", value: "1", sameSite: "Lax" },
  ])
}

export const test = base.extend<Fixtures>({
  signIn: async ({ context }, provide) => {
    await provide((user) => addSession(context, user))
  },
  problems: async ({ page }, provide) => {
    const problems: Array<string> = []
    page.on("pageerror", (error) => problems.push(error.message))
    page.on("console", (message) => {
      if (message.type() === "error") {
        problems.push(message.text())
      }
    })
    await provide(problems)
  },
})

export const readLibraryUrls = async (
  page: Page
): Promise<ReadonlyArray<string>> => {
  const response = await page.request.get("/api/data/links")
  const { links } = librarySchema.parse(await response.json())
  return links.map(({ url }) => url)
}

interface SavedFolder {
  readonly openedUrls?: ReadonlyArray<string>
  readonly title: string
  readonly files: ReadonlyArray<object>
}

export const saveLink = async (
  page: Page,
  url: string,
  folder?: SavedFolder
): Promise<void> => {
  const response = await page.request.post("/api/data/links/create-or-update", {
    headers: { Origin: E2E_ORIGIN, "Sec-Fetch-Site": "same-origin" },
    data: {
      operationId: crypto.randomUUID(),
      url,
      title: folder?.title ?? new URL(url).pathname.slice(1),
      meta: createMeta(folder?.files ?? [], folder?.openedUrls),
    },
  })
  if (!response.ok()) {
    throw new Error(`Saving ${url} answered ${response.status()}.`)
  }
}

export { expect } from "playwright/test"
