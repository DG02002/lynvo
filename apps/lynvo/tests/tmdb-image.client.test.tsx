import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, expect, it, vi } from "vitest"

import { TmdbImage } from "~/features/links/tmdb-image"

const showStill = async (connection: object | undefined) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("navigator", { connection, userAgent: "" })
  const page = document.createElement("div")
  const root = createRoot(page)
  await act(async () =>
    root.render(
      <TmdbImage
        path="/still.jpg"
        imageType="still"
        sizes="100vw"
        alt="Still"
        width={780}
        height={439}
      />
    )
  )
  const images = [...page.querySelectorAll("img")].map(
    ({ alt, srcset, src }) => ({
      alt,
      widths: (srcset || src).match(/(?<=\/w)\d+/g),
    })
  )
  await act(async () => root.unmount())
  return images
}

afterEach(() => vi.unstubAllGlobals())

const SHARP = { alt: "Still", widths: ["300", "780", "1280"] }

it("loads the sharp image on a normal connection", async () => {
  expect(await showStill({ effectiveType: "4g" })).toEqual([SHARP])
})

it("shows a small image first when the connection looks slow", async () => {
  expect(await showStill({ effectiveType: "3g", rtt: 1200 })).toEqual([
    { alt: "", widths: ["300"] },
    SHARP,
  ])
})

it("keeps the small image when the browser saves data", async () => {
  expect(await showStill({ saveData: true })).toEqual([
    { alt: "Still", widths: ["300"] },
  ])
})

it("keeps HD stills with reduced TV effects unless Data Saver is on", async () => {
  vi.stubGlobal("TVBro", {})
  expect(await showStill({ effectiveType: "4g" })).toEqual([
    { alt: "Still", widths: ["780", "1280"] },
  ])
  expect(await showStill({ saveData: true })).toEqual([
    { alt: "Still", widths: ["300"] },
  ])
})
