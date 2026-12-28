import {
  collectHtml,
  decodeHtmlEntities,
} from "@dg02002/lynvo-plugin-server-protocol"
import { expect, it } from "vitest"

it("streams title fragments and anchor attributes through the native rewriter", async () => {
  const fragments: Array<string> = []
  const urls: Array<string | null> = []
  await collectHtml(
    '<title>A &amp; B</title><a href="/one">One</a><a href="/two">Two</a>',
    {
      title: {
        text(chunk) {
          fragments.push(chunk.text)
        },
      },
      "a[href]": {
        element(anchor) {
          urls.push(anchor.getAttribute("href"))
        },
      },
    }
  )
  expect(decodeHtmlEntities(fragments.join(""))).toBe("A & B")
  expect(urls).toEqual(["/one", "/two"])
})
