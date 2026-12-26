import { beforeEach, expect, it } from "vitest"

import { keepSharedLinkForSignIn, takeSharedLink } from "~/lib/shared-link"

const SHARED = "https://files.example/private.mkv?token=secret"

beforeEach(() => {
  sessionStorage.clear()
})

const visit = (address: string) =>
  window.history.replaceState(null, "", address)

it("takes a shared link once and removes it from the address bar", () => {
  visit(`/save#share=${encodeURIComponent(SHARED)}`)
  expect(takeSharedLink()).toBe(SHARED)
  expect(window.location.href).not.toContain("secret")
  expect(takeSharedLink()).toBeUndefined()
})

it("keeps a shared link through sign-in", () => {
  visit(`/auth/log-in#share=${encodeURIComponent(SHARED)}`)
  keepSharedLinkForSignIn()
  expect(window.location.href).not.toContain("secret")
  visit("/save")
  expect(takeSharedLink()).toBe(SHARED)
  expect(takeSharedLink()).toBeUndefined()
})

it("ignores addresses that are not web links", () => {
  visit(`/save?url=${encodeURIComponent("javascript:alert(1)")}`)
  expect(takeSharedLink()).toBeUndefined()
  expect(window.location.search).toBe("")
})
