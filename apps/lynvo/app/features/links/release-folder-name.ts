const LINE_COUNT_PATTERN = /^\d{3,4}[pi]$/i
const ULTRA_HD_PATTERN = /^(?:4k|uhd)$/i
const AV1_PATTERN = /^av1$/i
const HEVC_PATTERN = /^(?:hevc|[hx]\.?265)$/i
const AVC_PATTERN = /^(?:avc|[hx]\.?264)$/i
const DYNAMIC_RANGE_PATTERN = /^(?:dv|dovi|sdr|hlg|hdr(?:10(?:\+|p|plus)?)?)$/i
const RELEASE_TYPE_PATTERN =
  /^(?:web(?:-?(?:dl|rip))?|blu-?ray|remux|b[dr]-?rip|hdtv|dvd(?:rip)?)$/i
const REMUX_PATTERN = /^remux$/i
const DISC_PATTERN = /^blu-?ray$/i
const WEB_DOWNLOAD_PATTERN = /^web(?:-?dl)?$/i
const SERVICE_PATTERN =
  /^(?:NF|AMZN|DSNP|HMAX|MAX|ATVP|HULU|PCOK|PMTP|CR|JHS|ZEE5|SONY)$/
const UPPERCASE_TAG_PATTERN = /^(?!S\d)[A-Z][A-Z0-9]{1,5}$/

type ReleasePart = "service" | "codec" | "dynamicRange" | "releaseType"

const getCodec = (word: string): string | undefined => {
  if (AV1_PATTERN.test(word)) {
    return "AV1"
  }
  if (HEVC_PATTERN.test(word)) {
    return "HEVC"
  }
  return AVC_PATTERN.test(word) ? "AVC" : undefined
}

const getReleasePart = (word: string): ReleasePart | undefined => {
  if (getCodec(word)) {
    return "codec"
  }
  if (DYNAMIC_RANGE_PATTERN.test(word)) {
    return "dynamicRange"
  }
  if (RELEASE_TYPE_PATTERN.test(word)) {
    return "releaseType"
  }
  return SERVICE_PATTERN.test(word) ? "service" : undefined
}

const findResolutionIndex = (words: ReadonlyArray<string>): number => {
  const lineCountIndex = words.findIndex((word) =>
    LINE_COUNT_PATTERN.test(word)
  )
  return lineCountIndex === -1
    ? words.findIndex((word) => ULTRA_HD_PATTERN.test(word))
    : lineCountIndex
}

const isUltraHd = (resolution: string): boolean =>
  ULTRA_HD_PATTERN.test(resolution) || resolution.startsWith("2160")

const AUDIO_PATTERN = /\s*\[([^[\]]+)\](?=\s*(?:\(\d+\)\s*)?$)/
const AUDIO_DETAIL_PATTERN =
  /\b(?:[1-9]\.[01]|hindi|english|tamil|telugu|malayalam|kannada|bengali|marathi|punjabi|gujarati|urdu|japanese|korean|chinese|mandarin|cantonese|thai|spanish|french|german|italian|portuguese|russian|turkish|arabic|dual|multi)\b/i

export const splitFolderAudio = (
  label: string
): { readonly name: string; readonly audio?: string } => {
  const audio = AUDIO_PATTERN.exec(label)?.[1]
  return audio && AUDIO_DETAIL_PATTERN.test(audio)
    ? { name: label.replace(AUDIO_PATTERN, ""), audio }
    : { name: label }
}

const formatReleaseName = (label: string): string => {
  const words = label.split(/\s+/).filter(Boolean)
  const resolutionIndex = findResolutionIndex(words)
  const resolution = words[resolutionIndex]
  if (
    resolution === undefined ||
    words.filter((word) => LINE_COUNT_PATTERN.test(word)).length > 1
  ) {
    return label
  }
  const hasCodec = words.some((word) => getCodec(word) !== undefined)
  const parts = words.map((word, index) => {
    const isLeadingTag =
      hasCodec && index < resolutionIndex && UPPERCASE_TAG_PATTERN.test(word)
    return {
      word,
      part: getReleasePart(word) ?? (isLeadingTag ? "service" : undefined),
    }
  })
  if (parts.slice(0, resolutionIndex).some(({ part }) => part === undefined)) {
    return label
  }
  const others = parts.filter((_, index) => index !== resolutionIndex)
  const pick = (wanted: ReleasePart | undefined) =>
    others.flatMap(({ word, part }) => (part === wanted ? [word] : []))
  const dynamicRange = pick("dynamicRange")
  const isHevcExpected =
    isUltraHd(resolution) || dynamicRange.some((word) => !/^sdr$/i.test(word))
  const codecs = [...new Set(pick("codec").map(getCodec))].filter(
    (codec) => codec !== "HEVC" || !isHevcExpected
  )
  const services = pick("service")
  const allReleaseTypes = pick("releaseType")
  const isRemux = allReleaseTypes.some((word) => REMUX_PATTERN.test(word))
  const releaseTypes = allReleaseTypes.filter(
    (word) =>
      !(services.length > 0 && WEB_DOWNLOAD_PATTERN.test(word)) &&
      !(isRemux && DISC_PATTERN.test(word))
  )
  return [
    resolution,
    ...services,
    ...codecs,
    dynamicRange.join("-"),
    ...releaseTypes,
    ...pick(undefined),
  ]
    .filter(Boolean)
    .join(" ")
}

export const getReleaseFolderName = (label: string): string => {
  const { name, audio } = splitFolderAudio(label)
  return [formatReleaseName(name), audio].filter(Boolean).join(" · ")
}
