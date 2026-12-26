import { describe, expect, it } from "vitest"

import {
  createNodeExtractRequest,
  getExtractTarget,
  NODE_IDENTITY_ERROR,
  nodeInputSchema,
  resolvableNodeSchema,
} from "../src/index"

const nodeIdentities = [
  { label: "node URL", nodeUrl: "https://example.com/node" },
  { label: "resource ID", resourceId: "opaque-resource-id" },
  {
    label: "node URL and resource ID",
    nodeUrl: "https://example.com/node",
    resourceId: "opaque-resource-id",
  },
]

describe("node identity", () => {
  it.each(nodeIdentities)("accepts $label for node input", (identity) => {
    const result = nodeInputSchema.decode({
      kind: "node",
      ...identity,
    })

    expect(result.ok).toBe(true)
  })

  it.each(nodeIdentities)("accepts $label for resolvable nodes", (identity) => {
    const result = resolvableNodeSchema.decode({
      kind: "resolvable",
      ...identity,
    })

    expect(result.ok).toBe(true)
  })

  it("rejects node input without an identity", () => {
    const result = nodeInputSchema.decode({
      kind: "node",
    })

    expect(!result.ok).toBe(true)
  })

  it("rejects resolvable nodes without an identity", () => {
    const result = resolvableNodeSchema.decode({
      kind: "resolvable",
    })

    expect(!result.ok).toBe(true)
  })

  it("uses a resource ID when a node URL is absent", () => {
    const request = createNodeExtractRequest({
      resourceId: "opaque-resource-id",
    })

    expect(request).toEqual({
      input: { kind: "node", resourceId: "opaque-resource-id" },
    })
    expect(getExtractTarget(request)).toEqual({
      kind: "resourceId",
      resourceId: "opaque-resource-id",
    })
  })

  it("rejects a node request without an identity", () => {
    expect(() =>
      createNodeExtractRequest(
        // SAFETY: Bypass the compile-time identity requirement to exercise
        // the runtime guard for malformed JavaScript callers.
        {} as Parameters<typeof createNodeExtractRequest>[0]
      )
    ).toThrow(NODE_IDENTITY_ERROR)
  })
})
