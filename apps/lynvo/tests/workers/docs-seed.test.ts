import { env } from "cloudflare:workers"
import { Schema } from "effect"
import { describe, expect, it, vi } from "vitest"

import { formatPlayableValidity } from "../../app/features/links/format-playable-expiry"
import { getGalleryGroups } from "../../app/features/links/media-artwork/gallery-grouping"
import { getSavedLinkInteractionState } from "../../app/features/links/saved-link-interaction"
import { linkMetadataSchema } from "../../app/features/links/storage-schemas"
import type {
  ExtractedLink,
  LinkMetadata,
  SavedLinkListItem,
} from "../../app/features/links/types"
import { getSaveDateGroupLabel } from "../../app/lib/save-date-groups"
import { SeedApiClient, seedDocsLinks } from "../../scripts/seed"
import { MediaArtworkResponseSchema } from "../../shared/api-contracts"
import { dispatchRequest } from "./request"

const SEED_TIME = Date.now()
const DAY_MS = 24 * 60 * 60 * 1000

interface SavedLinkSnapshot {
  readonly id: string
  readonly url: string
  readonly title: string | null
  readonly metaJson: string
  readonly createdAt: number
  readonly extractionState: string
  readonly extractionError: string | null
}

interface LinksResponse {
  readonly links: ReadonlyArray<SavedLinkSnapshot>
}

const LinksResponseSchema = Schema.Struct({
  links: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      url: Schema.String,
      title: Schema.NullOr(Schema.String),
      metaJson: Schema.String,
      createdAt: Schema.Number,
      extractionState: Schema.String,
      extractionError: Schema.NullOr(Schema.String),
    })
  ),
})

const readMetadata = (savedLink: SavedLinkSnapshot): LinkMetadata =>
  Schema.decodeUnknownSync(linkMetadataSchema)(JSON.parse(savedLink.metaJson))

const toLinkViewItem = (savedLink: SavedLinkSnapshot): SavedLinkListItem => {
  const item: SavedLinkListItem = {
    kind: "saved",
    id: savedLink.id,
    url: savedLink.url,
    timestamp: savedLink.createdAt,
    metadata: readMetadata(savedLink),
  }
  if (savedLink.title) {
    item.title = savedLink.title
  }
  return item
}

const findMediaNode = (
  nodes: ReadonlyArray<ExtractedLink> | undefined,
  label: string
): ExtractedLink | undefined => nodes?.find((node) => node.label === label)

const findGalleryGroupItems = (
  galleryGroups: ReturnType<typeof getGalleryGroups>,
  displayTitle: string
) => galleryGroups.find((group) => group.displayTitle === displayTitle)?.items

const createApi = (overrides: Partial<Env> = {}): SeedApiClient => {
  // SAFETY: The Cloudflare test environment supplies the generated Env bindings; only the two local development flags are overridden.
  const environment = {
    ...env,
    ENVIRONMENT: "development",
    LYNVO_NO_AUTH: "true",
    ...overrides,
  } as Env
  const fetchFromWorker: typeof fetch = async (input, init) =>
    await dispatchRequest(new Request(input, init), environment)

  return new SeedApiClient("http://localhost:5173", fetchFromWorker)
}

describe("docs seed CLI Saved link fixtures", () => {
  it("converges through the same-origin API with stable links and dates", async () => {
    const api = createApi()
    const staleUrl = "https://stale.example.invalid/remove-me"
    await api.mutate({
      method: "POST",
      path: "/api/data/links/create-or-update",
      body: {
        operationId: crypto.randomUUID(),
        url: staleUrl,
        title: "Stale link",
        meta: JSON.stringify({
          schemaVersion: 3,
          source: {},
          extraction: { extractedLinks: [] },
          playback: { openedUrls: [], resolvedMirrors: {} },
        }),
      },
      retryWithOperationId: true,
    })

    const firstSeed = await seedDocsLinks(api, {
      seedTime: SEED_TIME,
      pluginServerId: "local-plugin-server",
    })
    const secondSeed = await seedDocsLinks(api, {
      seedTime: SEED_TIME,
      pluginServerId: "local-plugin-server",
    })
    const snapshot = await api.get<LinksResponse>(
      "/api/data/links",
      LinksResponseSchema
    )
    const firstIds = new Map(firstSeed.map((link) => [link.url, link.id]))
    const secondIds = new Map(secondSeed.map((link) => [link.url, link.id]))

    expect(snapshot.links).toHaveLength(45)
    expect(snapshot.links.some((link) => link.url === staleUrl)).toBe(false)
    expect(
      [...secondIds.entries()].toSorted(([leftUrl], [rightUrl]) =>
        leftUrl.localeCompare(rightUrl)
      )
    ).toEqual(
      [...firstIds.entries()].toSorted(([leftUrl], [rightUrl]) =>
        leftUrl.localeCompare(rightUrl)
      )
    )
    // Several titles now have more than one Saved link, so the newest entry
    // (the list is newest-first) wins for each title.
    const dateByTitle = new Map<string, number>()
    for (const link of snapshot.links) {
      if (link.title === null) {
        continue
      }
      if (!dateByTitle.has(link.title)) {
        dateByTitle.set(link.title, link.createdAt)
      }
    }
    expect(dateByTitle.get("TV Shows")).toBe(SEED_TIME - 12 * DAY_MS)
    expect(dateByTitle.get("Movies")).toBe(SEED_TIME - 12 * DAY_MS)
    expect(dateByTitle.get("12 Angry Men")).toBe(SEED_TIME)
    expect(dateByTitle.get("Taxi Driver")).toBe(SEED_TIME)
    expect(dateByTitle.get("Mindhunter")).toBe(SEED_TIME)
    expect(dateByTitle.get("When Life Gives You Tangerines")).toBe(SEED_TIME)
    expect(dateByTitle.get("The Prestige")).toBe(SEED_TIME - 4 * DAY_MS)
    expect(dateByTitle.get("The Godfather Part II")).toBe(
      SEED_TIME - 10 * DAY_MS
    )
    expect(dateByTitle.get("The Sopranos")).toBe(SEED_TIME - DAY_MS)
    expect(getSaveDateGroupLabel(SEED_TIME, SEED_TIME)).toBe("Today")

    const dateGroupCounts = new Map<string, number>()
    for (const link of snapshot.links) {
      const label = getSaveDateGroupLabel(link.createdAt, SEED_TIME)
      dateGroupCounts.set(label, (dateGroupCounts.get(label) ?? 0) + 1)
    }
    expect(dateGroupCounts.get("Today")).toBe(7)
    expect(
      [...dateGroupCounts.values()].toSorted((left, right) => left - right)
    ).toEqual([1, 1, 1, 7, 7, 8, 8, 12])

    const todayLinks = snapshot.links.filter(
      (link) => link.createdAt === SEED_TIME
    )
    expect(
      todayLinks
        .map((link) => link.title)
        .filter((title): title is string => title !== null)
        .toSorted((left, right) => left.localeCompare(right))
    ).toEqual([
      "12 Angry Men",
      "Mindhunter",
      "Severance",
      "Taxi Driver",
      "The Bear",
      "The Sandman",
      "When Life Gives You Tangerines",
    ])
    const todayGalleryItems = todayLinks.map(toLinkViewItem)
    const todayGalleryTitles = getGalleryGroups(todayGalleryItems).map(
      (group) => group.displayTitle
    )
    expect(todayGalleryTitles).toEqual(
      todayGalleryTitles.toSorted((left, right) => left.localeCompare(right))
    )
    expect(
      getGalleryGroups(todayGalleryItems.toReversed()).map(
        (group) => group.displayTitle
      )
    ).toEqual(todayGalleryTitles)

    const weekdayGroup = getSaveDateGroupLabel(
      SEED_TIME - 2 * DAY_MS,
      SEED_TIME
    )
    expect(weekdayGroup).not.toBe("Today")
    expect(weekdayGroup).not.toBe("Older")
    expect(getSaveDateGroupLabel(SEED_TIME - 10 * DAY_MS, SEED_TIME)).toBe(
      "Older"
    )

    const tvLibrary = snapshot.links.find((link) => link.title === "TV Shows")
    const movieLibrary = snapshot.links.find((link) => link.title === "Movies")
    const prestige = snapshot.links.find(
      (link) => link.title === "The Prestige"
    )
    const expired = snapshot.links.find(
      (link) => link.title === "The Godfather Part II"
    )
    const failed = snapshot.links.find((link) => link.title === "The Sopranos")
    const sandmanSeasons = snapshot.links.filter(
      (link) => link.title === "The Sandman"
    )
    expect(sandmanSeasons).toHaveLength(3)
    expect(
      sandmanSeasons.find((link) => link.url.endsWith("Season%2001/"))
        ?.createdAt
    ).toBe(SEED_TIME - 2 * DAY_MS)
    expect(
      sandmanSeasons.find((link) => link.url.endsWith("Season%2002/"))
        ?.createdAt
    ).toBe(SEED_TIME - 4 * DAY_MS)
    expect(tvLibrary).toBeDefined()
    expect(movieLibrary).toBeDefined()
    expect(expired).toBeDefined()
    expect(prestige).toBeDefined()
    expect(failed).toBeDefined()
    if (!tvLibrary || !movieLibrary || !prestige || !expired) {
      throw new Error(
        "The docs scenario is missing its TV library, movie library, The Prestige, or expired media fixture."
      )
    }
    const twelveAngryMen = snapshot.links.find(
      (link) => link.title === "12 Angry Men"
    )
    const twelveAngryMenMetadata =
      twelveAngryMen && readMetadata(twelveAngryMen)
    expect(twelveAngryMenMetadata?.playback.openedUrls).toContain(
      "https://media.example.invalid/lynvo-demo/12-angry-men-1957.mkv"
    )
    const severanceSeason = snapshot.links.find((link) =>
      link.url.endsWith("Severance/Season%2001/")
    )
    const frierenSeason = snapshot.links.find((link) =>
      link.url.endsWith("Frieren/Season%2001/")
    )
    expect(
      severanceSeason && readMetadata(severanceSeason).playback.openedUrls
    ).toEqual([
      "https://media.example.invalid/lynvo-demo/severance-s01e01.mkv",
      "https://media.example.invalid/lynvo-demo/severance-s01e02.mkv",
    ])
    expect(
      frierenSeason && readMetadata(frierenSeason).playback.openedUrls
    ).toEqual([
      "https://media.example.invalid/lynvo-demo/frieren-s01e01.mkv",
      "https://media.example.invalid/lynvo-demo/frieren-s01e02.mkv",
      "https://media.example.invalid/lynvo-demo/frieren-s01e03.mkv",
    ])
    expect(
      getSavedLinkInteractionState(toLinkViewItem(tvLibrary), SEED_TIME).isNew
    ).toBe(true)
    expect(
      getSavedLinkInteractionState(toLinkViewItem(prestige), SEED_TIME).isNew
    ).toBe(true)
    const tvLibraryMetadata = readMetadata(tvLibrary)
    const movieLibraryMetadata = readMetadata(movieLibrary)
    expect(tvLibraryMetadata.playback.openedUrls).toEqual([])
    expect(tvLibraryMetadata.artwork).toBeUndefined()
    expect(tvLibraryMetadata).not.toHaveProperty("artworkPolicy")
    const tvLibraryNodes = tvLibraryMetadata.extraction.extractedLinks
    const mindhunterFolder = findMediaNode(tvLibraryNodes, "Mindhunter")
    const mindhunterSeasonOne = findMediaNode(
      mindhunterFolder?.children,
      "Season 01"
    )
    const mindhunterSeasonTwo = findMediaNode(
      mindhunterFolder?.children,
      "Season 02"
    )
    const sandmanFolder = findMediaNode(tvLibraryNodes, "The Sandman")
    const sandmanSeasonsInLibrary = sandmanFolder?.children
    const movieLibraryNodes = movieLibraryMetadata.extraction.extractedLinks
    expect(tvLibraryNodes.map((node) => node.label)).toEqual([
      "Mindhunter",
      "The Sandman",
    ])
    expect(mindhunterFolder?.children?.map((node) => node.label)).toEqual([
      "Season 01",
      "Season 02",
    ])
    expect(mindhunterSeasonOne?.children?.[0]?.label).toBe(
      "Mindhunter (2017) - S01E01 - Episode 1 - 1080p Blu-ray HEVC.mkv"
    )
    expect(mindhunterSeasonTwo?.mediaNodeKind).toBe("resolvable")
    expect(sandmanSeasonsInLibrary?.map((node) => node.label)).toEqual([
      "Season 01",
      "Season 02",
    ])
    expect(movieLibraryNodes.map((node) => node.label)).toEqual([
      "12 Angry Men (1957) - 2160p Blu-ray HEVC.mkv",
      "Taxi Driver (1976) - 1080p Blu-ray AVC.mkv",
    ])
    expect(movieLibraryNodes.some((node) => node.type === "folder")).toBe(false)
    const galleryGroups = getGalleryGroups(
      sandmanSeasons.map((link) => ({
        kind: "saved" as const,
        id: link.id,
        url: link.url,
        title: link.title ?? undefined,
        timestamp: link.createdAt,
        metadata: readMetadata(link),
      }))
    )
    expect(galleryGroups.map((group) => group.displayTitle).toSorted()).toEqual(
      ["The Sandman S01", "The Sandman S02"]
    )
    // The Season 02 folder and the separately saved direct episode share one
    // gallery group: the same episode reached through two Sources.
    expect(
      findGalleryGroupItems(galleryGroups, "The Sandman S02")
    ).toHaveLength(2)

    // A show folder saved first and the same first episode saved as a new
    // direct link afterwards still land in one gallery group.
    const severanceGalleryGroups = getGalleryGroups(
      snapshot.links
        .filter((link) => link.title === "Severance")
        .map(toLinkViewItem)
    )
    expect(
      severanceGalleryGroups.map((group) => group.displayTitle).toSorted()
    ).toEqual(["Severance (2022) S01", "Severance (2022) S02"])
    expect(
      findGalleryGroupItems(severanceGalleryGroups, "Severance (2022) S01")
    ).toHaveLength(2)
    expect(
      findGalleryGroupItems(severanceGalleryGroups, "Severance (2022) S02")
    ).toHaveLength(1)

    // A folder spanning several titles keeps its own name instead of posing
    // as one of its contents.
    const downloadsFolder = snapshot.links.find(
      (link) => link.title === "Downloads"
    )
    if (!downloadsFolder) {
      throw new Error("The docs scenario is missing its Downloads fixture.")
    }
    const downloadsGalleryGroups = getGalleryGroups([
      toLinkViewItem(downloadsFolder),
    ])
    expect(downloadsGalleryGroups).toHaveLength(1)
    expect(downloadsGalleryGroups[0]?.displayTitle).toBe("Downloads")
    expect(downloadsGalleryGroups[0]?.artworkRequest).toBeUndefined()

    // The same title with different years stays split into two groups.
    const officeGalleryGroups = getGalleryGroups(
      snapshot.links
        .filter(
          (link) =>
            link.title === "The Office (US)" || link.title === "The Office (UK)"
        )
        .map(toLinkViewItem)
    )
    expect(
      officeGalleryGroups.map((group) => group.displayTitle).toSorted()
    ).toEqual(["The Office (2001) S01", "The Office (2005) S01"])

    const failedMetadata = failed && readMetadata(failed)
    expect(failed?.extractionState).toBe("failed")
    expect(failed?.extractionError).toBe(
      "The Plugin could not resolve this Source URL."
    )
    expect(failedMetadata?.debugLog).toHaveLength(1)

    const mrRobotFailed = snapshot.links.find(
      (link) => link.title === "Mr. Robot"
    )
    const mrRobotFailedMetadata = mrRobotFailed && readMetadata(mrRobotFailed)
    expect(mrRobotFailed?.extractionState).toBe("failed")
    expect(mrRobotFailed?.extractionError).toBe(
      "The Source timed out while resolving this link."
    )
    expect(mrRobotFailedMetadata?.debugLog?.[0]?.errorCode).toBe(
      "TEMPORARY_FAILURE"
    )

    const severance = snapshot.links.find((link) =>
      readMetadata(link).extraction.extractedLinks.some(
        (node) =>
          node.label ===
          "Severance (2022) - S02E03 - Who Is Alive? - 2160p Blu-ray HEVC HDR10.mkv"
      )
    )
    const severanceMetadata = severance && readMetadata(severance)
    const severanceNode = severanceMetadata?.extraction.extractedLinks[0]
    expect(severanceNode).toMatchObject({
      label:
        "Severance (2022) - S02E03 - Who Is Alive? - 2160p Blu-ray HEVC HDR10.mkv",
      expiry: SEED_TIME + 3 * DAY_MS + 5 * 60 * 60 * 1000 + 30 * 60 * 1000,
    })
    expect(formatPlayableValidity(severanceNode?.expiry ?? 0, SEED_TIME)).toBe(
      "Link valid for 3d 5h"
    )
    const expiredMetadata = expired && readMetadata(expired)
    expect(
      formatPlayableValidity(
        expiredMetadata?.extraction.extractedLinks[0]?.expiry ?? 0,
        SEED_TIME
      )
    ).toBe("Link may have expired")

    const artworkApi = createApi({
      TMDB_API_READ_ACCESS_TOKEN: "docs-seed-test-token",
    })
    const artworkFetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [
            {
              id: 987_654,
              title: "Lynvo docs seeded poster test",
              release_date: "2026-01-01",
              poster_path: "/docs-seed-poster-test.jpg",
            },
          ],
        }),
        { headers: { "content-type": "application/json" } }
      )
    )
    try {
      const artwork = await artworkApi.mutateForResponse({
        method: "POST",
        path: "/api/data/media-artwork",
        body: {
          requests: [
            {
              mediaKind: "movie",
              title: "Lynvo docs seeded poster test",
              year: 2026,
            },
          ],
        },
        responseSchema: MediaArtworkResponseSchema,
      })
      expect(artwork.results[0]?.posterPath).toBe("/docs-seed-poster-test.jpg")
      // The search plus the work-details pass that attaches the logo and
      // genres.
      expect(artworkFetch).toHaveBeenCalledTimes(2)
    } finally {
      artworkFetch.mockRestore()
    }
  })
})
