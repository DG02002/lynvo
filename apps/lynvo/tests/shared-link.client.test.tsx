import { beforeEach, expect, it } from "vitest"

import { wipeAccountStorage } from "~/lib/browser-storage"
import {
  clearPendingShare,
  keepSharedLinkForSignIn,
  takeSharedLink,
} from "~/lib/shared-link"

const SHARED = "https://files.example/private.mkv?token=secret"

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

const visit = (address: string) =>
  window.history.replaceState(null, "", address)

it("retains a shared link across sessions and removes it from the address bar", () => {
  visit(`/save#share=${encodeURIComponent(SHARED)}`)
  expect(takeSharedLink()).toBe(SHARED)
  expect(window.location.href).not.toContain("secret")
  sessionStorage.clear()
  expect(takeSharedLink()).toBe(SHARED)
  clearPendingShare(SHARED)
  expect(takeSharedLink()).toBeUndefined()
})

it("keeps a shared link through sign-in", () => {
  visit(`/auth/log-in#share=${encodeURIComponent(SHARED)}`)
  keepSharedLinkForSignIn()
  expect(window.location.href).not.toContain("secret")
  visit("/save")
  expect(takeSharedLink()).toBe(SHARED)
  sessionStorage.clear()
  expect(takeSharedLink()).toBe(SHARED)
  clearPendingShare(SHARED)
  expect(takeSharedLink()).toBeUndefined()
})

it("ignores addresses that are not web links", () => {
  visit(`/save?url=${encodeURIComponent("javascript:alert(1)")}`)
  expect(takeSharedLink()).toBeUndefined()
  expect(window.location.search).toBe("")
})

it("clears pending shares on sign out", async () => {
  visit("/save#share=" + encodeURIComponent(SHARED))
  expect(takeSharedLink()).toBe(SHARED)
  await wipeAccountStorage()
  expect(takeSharedLink()).toBeUndefined()
})
