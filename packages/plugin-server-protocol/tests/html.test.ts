import { expect, it } from "vitest"

import { decodeHtmlEntities, manifestResponse } from "../src/index"
it("decodes once without stripping literal tags or unknown entities", () => {
  expect(
    decodeHtmlEntities(
      "&lt;Director&#146;s Cut&gt; <Director's Cut> &amp;lt; &unknown; &eacute; &#x1F600; &#0;"
    )
  ).toBe("<Director’s Cut> <Director's Cut> &lt; &unknown; é 😀 �")
})
it("returns an empty 304 for a matching weak validator", async () => {
  const url = "https://server.example/manifest"
  const first = await manifestResponse(new Request(url), { version: 1 })
  const etag = first.headers.get("etag")
  expect(etag).toBeTruthy()
  const conditional = new Request(url, {
    headers: { "if-none-match": `"old", W/${etag}` },
  })
  const match = await manifestResponse(conditional, { version: 1 })
  expect(match.status).toBe(304)
  expect(match.body).toBeNull()
  expect((await manifestResponse(conditional, { version: 2 })).status).toBe(200)
})
