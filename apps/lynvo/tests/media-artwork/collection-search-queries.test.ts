import { describe, expect, it } from "vitest"

import { getCollectionSearchQueries } from "~/features/links/media-artwork/collection-search-queries"
import { getCollectionArtworkRequest } from "~/features/links/media-artwork/media-artwork-identity"

const harryPotterMembers = [
  { title: "Harry Potter and the Philosopher's Stone", year: 2001 },
  { title: "Harry Potter and the Chamber of Secrets", year: 2002 },
  { title: "Harry Potter and the Prisoner of Azkaban", year: 2004 },
]

describe("getCollectionSearchQueries", () => {
  it("searches the films' shared title prefix without dropping the leading words", () => {
    expect(
      getCollectionSearchQueries(
        "Harry Potter (2001-2011) 2160p",
        harryPotterMembers
      )
    ).toEqual(["harry potter"])
  })

  it("searches the cleaned label of a folder named after its franchise", () => {
    expect(
      getCollectionSearchQueries("The Dark Knight Trilogy (2005-2012) 1080p", [
        { title: "The Dark Knight", year: 2008 },
        { title: "The Dark Knight Rises", year: 2012 },
        { title: "Batman Begins", year: 2005 },
      ])
    ).toEqual(["the dark knight"])
  })

  it("tries the cleaned label first when the label holds a collection keyword", () => {
    expect(
      getCollectionSearchQueries("Wizard Saga", [
        { title: "Harry Potter and the Philosopher's Stone", year: 2001 },
        { title: "Harry Potter and the Chamber of Secrets", year: 2002 },
      ])
    ).toEqual(["wizard", "harry potter"])
  })

  it("tries the shared title prefix first when the label holds no collection keyword", () => {
    expect(
      getCollectionSearchQueries("Wizard Films", [
        { title: "Harry Potter and the Philosopher's Stone", year: 2001 },
        { title: "Harry Potter and the Chamber of Secrets", year: 2002 },
      ])
    ).toEqual(["harry potter", "wizard films"])
  })

  it("matches the keyword as a whole word, case-insensitively", () => {
    expect(
      getCollectionSearchQueries(
        "HARRY POTTER OCTALOGY 2160p",
        harryPotterMembers
      )
    ).toEqual(["harry potter"])
  })

  it("names no collection for a generic folder of unrelated films", () => {
    expect(
      getCollectionSearchQueries("Movies", [
        { title: "Inception", year: 2010 },
        { title: "Interstellar", year: 2014 },
      ])
    ).toEqual([])
  })

  it("names no collection when the shared prefix is a single short word", () => {
    expect(
      getCollectionSearchQueries("Folder", [
        { title: "Up", year: 2009 },
        { title: "Up Again", year: 2012 },
      ])
    ).toEqual([])
  })

  it.each(["Folder (2)", "Folder (10)", "Movies 2"])(
    "does not search numbered generic folder labels: %s",
    (folderLabel) => {
      expect(
        getCollectionSearchQueries(folderLabel, [
          { title: "Inception", year: 2010 },
          { title: "Interstellar", year: 2014 },
        ])
      ).toEqual([])
    }
  )

  it("keeps numeric-leading film titles searchable", () => {
    expect(
      getCollectionSearchQueries("28 Days Later", [
        { title: "28 Days Later", year: 2002 },
        { title: "28 Weeks Later", year: 2007 },
      ])
    ).toEqual(["28 days later"])
  })

  it.each([
    ["Harry_Potter_Collection_1080p", "harry potter"],
    ["The.Dark.Knight.Trilogy.2160p", "the dark knight"],
  ])(
    "cleans separators and release tags in collection labels",
    (label, query) => {
      expect(
        getCollectionSearchQueries(label, [
          { title: "Wizard One", year: 2001 },
          { title: "Wizard Two", year: 2002 },
        ])
      ).toEqual([query, "wizard"])
    }
  )

  it.each([
    ["Harry Potter Collection H.264", "harry potter"],
    ["The.Dark.Knight.Trilogy.H.265", "the dark knight"],
  ])(
    "strips dot-separated codec tags from collection labels",
    (label, query) => {
      expect(
        getCollectionSearchQueries(label, [
          { title: "Wizard One", year: 2001 },
          { title: "Wizard Two", year: 2002 },
        ])
      ).toEqual([query, "wizard"])
    }
  )

  it("ignores a leading article when comparing the films' titles", () => {
    expect(
      getCollectionSearchQueries("Folder", [
        { title: "The Matrix", year: 1999 },
        { title: "Matrix Reloaded", year: 2003 },
      ])
    ).toEqual(["matrix"])
  })
})

describe("getCollectionArtworkRequest", () => {
  it("builds the collection request with its members and queries", () => {
    expect(
      getCollectionArtworkRequest(
        "Harry Potter Octalogy (2001-2011)",
        harryPotterMembers
      )
    ).toEqual({
      title: "Harry Potter Octalogy (2001-2011)",
      collectionMembers: harryPotterMembers,
      collectionQueries: ["harry potter"],
    })
  })

  it("sends nothing when no query can be derived", () => {
    expect(
      getCollectionArtworkRequest("Movies", [
        { title: "Inception", year: 2010 },
        { title: "Interstellar", year: 2014 },
      ])
    ).toBeUndefined()
  })

  it("sends nothing for a single film, which cannot verify a collection", () => {
    expect(
      getCollectionArtworkRequest("Harry Potter Collection", [
        { title: "Harry Potter and the Philosopher's Stone", year: 2001 },
      ])
    ).toBeUndefined()
  })
})
