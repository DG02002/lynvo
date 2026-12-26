const LINK_DEBUG_LOG_ENTRY_LIMIT = 20

export const appendLinkDebugLog = <Entry>(
  previous: ReadonlyArray<Entry> | undefined,
  entry: Entry
): Array<Entry> =>
  [...(previous ?? []), entry].slice(-LINK_DEBUG_LOG_ENTRY_LIMIT)
