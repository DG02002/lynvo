import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"

import { expect, it, vi } from "vitest"
const source = readFileSync(
  new URL("../public/first-screen.js", import.meta.url),
  "utf8"
)
const show = (options: {
  path?: string
  build?: string
  user?: string
  cookie?: string
  search?: string
}) => {
  const snapshot = {
    build: "one",
    userId: "owner",
    view: "gallery",
    items: [{ key: "link", title: "A link" }],
  }
  const storage = new Map([
    ["lynvo-session:v1", JSON.stringify({ userId: options.user ?? "owner" })],
    ["lynvo-first-screen:v1", JSON.stringify(snapshot)],
  ])
  const replaceWith = vi.fn()
  const document = {
    cookie: options.cookie ?? "lynvo_signed_in=1",
    currentScript: { dataset: { build: options.build ?? "one" } },
    createElement: () => ({
      dataset: {},
      append: vi.fn(),
      addEventListener: vi.fn(),
    }),
    querySelector: () => ({ replaceWith }),
  }
  runInNewContext(source, {
    document,
    localStorage: { getItem: (name: string) => storage.get(name) },
    location: {
      pathname: options.path ?? "/save",
      search: options.search ?? "",
    },
  })
  return replaceWith.mock.calls.length
}
it("only restores the same account and build on a signed-in library root", () => {
  expect(show({})).toBe(1)
  expect(show({ cookie: "" })).toBe(0)
  expect(show({ build: "two" })).toBe(0)
  expect(show({ user: "guest" })).toBe(0)
  expect(show({ path: "/save/folder/123" })).toBe(0)
  expect(show({ search: "?group=test" })).toBe(0)
})

it("leaves another account's response unread by the early preview", async () => {
  const links = Response.json(
    { links: [] },
    { headers: { "X-Lynvo-User-Id": "other" } }
  )
  const early = {
    links: Promise.resolve(links),
    session: Promise.resolve(
      Response.json({ status: "authenticated", userId: "owner" })
    ),
  }
  await runInNewContext(
    source + '\nreadEarlyLibrary({isConnected:true},"gallery",null)',
    {
      location: { pathname: "/" },
      window: { lynvoEarlyResponses: early },
    }
  )
  expect(links.bodyUsed).toBe(false)
})
