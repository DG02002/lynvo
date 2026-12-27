export interface WatchableEntry {
  readonly key: string
  readonly isWatched: boolean
}

export const findNextUnwatched = (
  entries: ReadonlyArray<WatchableEntry>
): string | undefined => {
  const lastWatchedIndex = entries.findLastIndex((entry) => entry.isWatched)
  const next =
    entries.slice(lastWatchedIndex + 1).find((entry) => !entry.isWatched) ??
    entries.find((entry) => !entry.isWatched)
  return next?.key
}
