import { describe, expect, it } from "vitest"

import { formatItemCount } from "~/lib/format-item-count"

describe("formatItemCount", () => {
  it("uses the singular form for one item", () => {
    expect(formatItemCount(1)).toBe("1 item")
  })

  it("uses the plural form for zero and multiple items", () => {
    expect(formatItemCount(0)).toBe("0 items")
    expect(formatItemCount(2)).toBe("2 items")
  })
})
