import { describe, expect, it } from "vitest"
import { readPluginServerAddress } from "~shared/plugin-server-address"

import { validateCustomPluginServer } from "~/features/site/settings/plugin-settings-schemas"

const LOCAL = ["localhost:8798", "http://localhost:8798/", "LOCALHOST:8798"]
const REFUSED = [
  "",
  "plugins.example",
  "http://plugins.example",
  "http://127.0.0.1:8798",
  "http://192.168.1.20:8798",
  "http://localhost.example",
  "ftp://localhost",
]

describe.each([{ allowLocal: true }, { allowLocal: false }])(
  "with $allowLocal for allowLocal",
  (rules) => {
    it("accepts HTTPS and asks for a key", () => {
      expect(
        readPluginServerAddress(" https://plugins.example/v1/?a=1#b ", rules)
      ).toEqual({
        ok: true,
        baseUrl: "https://plugins.example/v1",
        requiresApiKey: true,
      })
    })

    it.each(REFUSED)("refuses %j", (value) => {
      expect(readPluginServerAddress(value, rules).ok).toBe(false)
    })
  }
)

it.each(LOCAL)("accepts %s without a key in development only", (value) => {
  expect(readPluginServerAddress(value, { allowLocal: true })).toEqual({
    ok: true,
    baseUrl: "http://localhost:8798",
    requiresApiKey: false,
  })
  expect(readPluginServerAddress(value, { allowLocal: false }).ok).toBe(false)
})

it("asks for a key on every live address, localhost included", () => {
  expect(
    readPluginServerAddress("https://localhost", { allowLocal: false })
  ).toMatchObject({ requiresApiKey: true })
})

it("explains a missing key next to the field", () => {
  expect(
    validateCustomPluginServer({ baseUrl: "https://a.example", apiKey: " " })
      .apiKey
  ).toBe("Enter the Plugin Server API key.")
  expect(
    validateCustomPluginServer({ baseUrl: "localhost:8798", apiKey: "" })
  ).toEqual({ baseUrl: undefined, apiKey: undefined })
})
