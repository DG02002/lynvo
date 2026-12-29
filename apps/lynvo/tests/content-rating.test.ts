import { expect, it } from "vitest"

import { getContentRatingLabel } from "~/features/links/content-rating"

it.each([
  ["19", "19+"],
  ["TV-14", "TV-14+"],
  ["PG-13", "PG-13+"],
  ["12A", "12A 12+"],
  ["TV-MA 17+", "TV-MA 17+"],
  ["U/A 13+", "U/A 13+"],
  ["PG", "PG"],
  ["NR", undefined],
  [" ", undefined],
  [undefined, undefined],
])("shows %s as %s", (rating, label) => {
  expect(getContentRatingLabel(rating)).toBe(label)
})
