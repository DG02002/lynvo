import { describe, expect, it } from "vitest"

import { decideShare, readSharedUrl } from "../workers/share"

describe("share target", () => {
  it("extracts the first URL from shared text", () => {
    const form = new FormData()
    form.set("text", "Watch https://example.com/video?id=1!")
    expect(readSharedUrl(form)).toBe("https://example.com/video?id=1")
  })

  it("prefills login for anonymous shares", () => {
    expect(
      decideShare({
        url: "https://example.com",
        signedIn: false,
        fetchSite: "none",
      })
    ).toEqual({
      kind: "redirect",
      location: "/auth/log-in#share=https%3A%2F%2Fexample.com",
    })
  })

  it("prefills the save form for browser shares", () => {
    expect(
      decideShare({
        url: "https://example.com",
        signedIn: true,
        fetchSite: "same-origin",
      })
    ).toEqual({
      kind: "redirect",
      location: "/save#share=https%3A%2F%2Fexample.com",
    })
  })
})
