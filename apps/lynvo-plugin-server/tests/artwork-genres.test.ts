import { expect, it } from "vitest"

import { getGenreNames } from "../src/artwork/genres"

it.each([
  [
    ["Animation", "Sci-Fi & Fantasy", "Action & Adventure"],
    ["anime", "dark fantasy"],
    ["Anime", "Fantasy", "Action"],
  ],
  [
    ["Animation", "Sci-Fi & Fantasy"],
    ["superhero"],
    ["Animation", "Sci-Fi & Fantasy"],
  ],
  [["Sci-Fi & Fantasy", "Drama"], ["space opera"], ["Sci-Fi", "Drama"]],
  [["Sci-Fi & Fantasy"], ["magic", "robot"], ["Sci-Fi & Fantasy"]],
  [["Action", "Science Fiction"], [], ["Action", "Sci-Fi"]],
])("names %j with keywords %j as %j", (genres, keywords, expected) => {
  const toEntries = (names: ReadonlyArray<string>) =>
    names.map((name) => ({ name }))
  expect(
    getGenreNames({
      genres: toEntries(genres),
      keywords: { results: toEntries(keywords) },
    })
  ).toEqual(expected)
  expect(
    getGenreNames({
      genres: toEntries(genres),
      keywords: { keywords: toEntries(keywords) },
    })
  ).toEqual(expected)
})
