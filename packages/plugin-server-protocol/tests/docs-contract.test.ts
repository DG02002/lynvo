import { readFile } from "node:fs/promises"

import { describe, expect, it } from "vitest"

import {
  ERROR_CODES,
  extractErrorSchema,
  extractRequestSchema,
  extractSuccessSchema,
  mediaNodeSchema,
  pluginServerManifestSchema,
  PROTOCOL_ERROR_STATUS,
  usageResponseSchema,
} from "../src/index"

const documentedShapes = [
  { field: "protocolVersion", schema: pluginServerManifestSchema },
  { field: "nodes", schema: extractSuccessSchema },
  { field: "error", schema: extractErrorSchema },
  { field: "input", schema: extractRequestSchema },
  { field: "metrics", schema: usageResponseSchema },
  { field: "kind", schema: mediaNodeSchema },
]

type DocumentationAssertion =
  | "nodeIdentity"
  | "extractTarget"
  | "statusTable"
  | "errorCodes"

const documentationExpectations = new Map<
  URL,
  ReadonlyArray<DocumentationAssertion>
>([
  [
    new URL("../docs/spec.md", import.meta.url),
    ["nodeIdentity", "statusTable"],
  ],
  [
    new URL("../docs/author-guide.md", import.meta.url),
    ["nodeIdentity", "extractTarget"],
  ],
  [
    new URL(
      "../../../apps/lynvo/app/features/site/docs/plugin-server/extract.mdx",
      import.meta.url
    ),
    ["nodeIdentity"],
  ],
  [
    new URL(
      "../../../apps/lynvo/app/features/site/docs/plugin-server/hono-routes.mdx",
      import.meta.url
    ),
    ["extractTarget"],
  ],
  [
    new URL(
      "../../../apps/lynvo/app/features/site/docs/plugin-server/errors.mdx",
      import.meta.url
    ),
    ["errorCodes"],
  ],
  [
    new URL(
      "../../../apps/lynvo/app/features/site/docs/plugin-server/authentication.mdx",
      import.meta.url
    ),
    [],
  ],
  [
    new URL(
      "../../../apps/lynvo/app/features/site/docs/plugin-server/manifest.mdx",
      import.meta.url
    ),
    [],
  ],
  [
    new URL(
      "../../../apps/lynvo/app/features/site/docs/plugin-server/usage-limits.mdx",
      import.meta.url
    ),
    [],
  ],
])

const documentationUrls = [...documentationExpectations.keys()]

const documentationUrlsFor = (assertion: DocumentationAssertion): Array<URL> =>
  [...documentationExpectations.entries()].flatMap(([url, assertions]) =>
    assertions.includes(assertion) ? [url] : []
  )

const documentationUrlFor = (assertion: DocumentationAssertion): URL => {
  const urls = documentationUrlsFor(assertion)
  if (urls.length !== 1) {
    throw new Error(
      `Expected exactly one documentation URL for ${assertion}, found ${urls.length}`
    )
  }
  const [url] = urls
  if (!url) {
    throw new Error(`Missing documentation URL for ${assertion}`)
  }
  return url
}

describe("published Plugin Server documentation", () => {
  it("accepts every documented JSON example", async () => {
    await Promise.all(
      documentationUrls.map(async (documentationUrl) => {
        const source = await readFile(documentationUrl, "utf8")
        for (const [, json] of source.matchAll(
          /```json[^\n]*\n([\s\S]*?)```/g
        )) {
          const example: object = JSON.parse(json)
          const shape = documentedShapes.find(({ field }) => field in example)
          expect(shape?.schema.decode(example) ?? { ok: true }).toMatchObject({
            ok: true,
          })
        }
      })
    )
  })

  it("keeps the documented HTTP status table aligned with the protocol mapping", async () => {
    const source = await readFile(documentationUrlFor("statusTable"), "utf8")
    const [, statusTable = ""] = source.split("### HTTP status mapping\n")
    const rows = [
      ...(statusTable?.matchAll(/^\| `([^`]+)`\s+\|\s+(\d+)\s+\|$/gm) ?? []),
    ]
    const documentedStatuses = Object.fromEntries(
      rows.map(([, code, status]) => [code, Number(status)])
    )

    expect(documentedStatuses).toEqual(PROTOCOL_ERROR_STATUS)
  })

  it("keeps the in-app error-code table aligned with the protocol codes", async () => {
    const source = await readFile(documentationUrlFor("errorCodes"), "utf8")
    const documentedCodes = [
      ...source.matchAll(/^\| `([^`]+)`\s+\|\s+\d+\s+\|\s+[^|]+\s+\|$/gm),
    ].map(([, code]) => code)

    expect(
      [...documentedCodes].toSorted((left, right) => left.localeCompare(right))
    ).toEqual(
      [...ERROR_CODES].toSorted((left, right) => left.localeCompare(right))
    )
  })

  it("documents URL and resource ID node identities on every guidance surface", async () => {
    await Promise.all(
      documentationUrlsFor("nodeIdentity").map(async (documentationUrl) => {
        const source = await readFile(documentationUrl, "utf8")
        expect(source).toContain("nodeUrl")
        expect(source).toContain("resourceId")
      })
    )
  })

  it("documents the discriminated extraction target on runtime guidance surfaces", async () => {
    await Promise.all(
      documentationUrlsFor("extractTarget").map(async (documentationUrl) => {
        const source = await readFile(documentationUrl, "utf8")
        expect(source).toContain("target.kind")
        expect(source).toContain("target.url")
        expect(source).toContain("resourceId")
      })
    )
  })
})
