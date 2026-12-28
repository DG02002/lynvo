import { expect, it } from "vitest"
import { getLinkTitle } from "~shared/link-title"

const URL_WITH_NAME = "https://films.example/dark-series-8713/"

it("prefers the page title over a name taken from the address", () => {
  expect(
    getLinkTitle(URL_WITH_NAME, {
      title: "dark-series-8713",
      pageTitle: "Dark (2017)",
    })
  ).toBe("Dark (2017)")
})

it("keeps a title that did not come from the address", () => {
  expect(
    getLinkTitle(URL_WITH_NAME, { title: "My show", pageTitle: "Dark (2017)" })
  ).toBe("My show")
})

it("falls back to the address when the page has no title", () => {
  expect(getLinkTitle(URL_WITH_NAME, { title: "dark-series-8713" })).toBe(
    "dark-series-8713"
  )
})
