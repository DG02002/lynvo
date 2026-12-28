import { choices } from "@dg02002/lynvo-plugin-server-protocol/decoder"

import type { ExtractedLink } from "./extracted-link"

export const VIDEO_QUALITIES = ["2160p", "1080p", "720p"] as const

export const videoQualitySchema = choices(VIDEO_QUALITIES)

export type VideoQuality = typeof videoQualitySchema.Type

const LINE_COUNT_PATTERN = /(?<![a-z\d])(\d{3,4})[pi](?![a-z\d])/gi
const ULTRA_HD_PATTERN = /(?<![a-z\d])(?:4k|uhd)(?![a-z\d])/i

const findQualities = (label: string): ReadonlyArray<string> => {
  const lineCounts = [...label.matchAll(LINE_COUNT_PATTERN)]
  if (lineCounts.length > 0) {
    return lineCounts.map(([, lines]) => `${lines}p`)
  }
  return ULTRA_HD_PATTERN.test(label) ? ["2160p"] : []
}

const isWanted = (label: string, wanted: ReadonlySet<string>): boolean => {
  const qualities = findQualities(label)
  return (
    qualities.length === 0 || qualities.some((quality) => wanted.has(quality))
  )
}

const keepWantedChildren = (
  link: ExtractedLink,
  wanted: ReadonlySet<string>
): ExtractedLink =>
  link.children
    ? { ...link, children: keepWanted(link.children, wanted) }
    : link

const keepWanted = (
  links: ReadonlyArray<ExtractedLink>,
  wanted: ReadonlySet<string>
): Array<ExtractedLink> => {
  const matching = links.filter(({ label }) => isWanted(label, wanted))
  const kept = matching.length > 0 ? matching : links
  return kept.map((link) => keepWantedChildren(link, wanted))
}

export const keepVideoQualities = (
  links: Array<ExtractedLink>,
  qualities: ReadonlyArray<VideoQuality>
): Array<ExtractedLink> =>
  qualities.length > 0 ? keepWanted(links, new Set(qualities)) : links
