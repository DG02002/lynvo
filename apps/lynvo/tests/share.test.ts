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

  it("saves same-origin WebAPK shares and direct shares", () => {
    expect(
      decideShare({
        url: "https://example.com",
        signedIn: true,
        fetchSite: "same-origin",
        origin: "https://lynvo.example",
        requestOrigin: "https://lynvo.example",
      })
    ).toEqual({
      kind: "save",
      url: "https://example.com",
    })
    expect(
      decideShare({
        url: "https://example.com",
        signedIn: true,
        fetchSite: "none",
      })
    ).toEqual({
      kind: "save",
      url: "https://example.com",
    })
  })

  it("prefills the save form for cross-site or unverified shares", () => {
    const prefill = {
      kind: "redirect",
      location: "/save#share=https%3A%2F%2Fexample.com",
    }
    expect(
      decideShare({
        url: "https://example.com",
        signedIn: true,
        fetchSite: "cross-site",
        origin: "https://other.example",
        requestOrigin: "https://lynvo.example",
      })
    ).toEqual(prefill)
    expect(
      decideShare({
        url: "https://example.com",
        signedIn: true,
        fetchSite: "same-site",
        origin: "https://sub.lynvo.example",
        requestOrigin: "https://lynvo.example",
      })
    ).toEqual(prefill)
    expect(
      decideShare({
        url: "https://example.com",
        signedIn: true,
        fetchSite: "same-origin",
        origin: "https://other.example",
        requestOrigin: "https://lynvo.example",
      })
    ).toEqual(prefill)
    expect(
      decideShare({
        url: "https://example.com",
        signedIn: true,
        fetchSite: undefined,
      })
    ).toEqual(prefill)
  })
})
