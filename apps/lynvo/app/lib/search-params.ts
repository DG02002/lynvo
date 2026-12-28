export type SearchValues = Readonly<Record<string, string | undefined>>

export const parseSearchValues = (search: string): Record<string, string> =>
  Object.fromEntries(new URLSearchParams(search))

const encodeSearchPart = (value: string): string =>
  encodeURIComponent(value).replaceAll("%2F", "/")

export const stringifySearchValues = (values: SearchValues): string => {
  const parts = Object.entries(values).flatMap(([key, value]) =>
    value === undefined
      ? []
      : [`${encodeSearchPart(key)}=${encodeSearchPart(value)}`]
  )
  return parts.length === 0 ? "" : `?${parts.join("&")}`
}
