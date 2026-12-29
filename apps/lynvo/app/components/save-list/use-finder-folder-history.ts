import { useMemo, useState } from "react"

import type { NavigationType } from "~/lib/navigation"

interface FolderHistoryEntry {
  key: string
  folderCodes: Array<string>
}

export interface FinderFolderHistoryOptions {
  locationKey: string
  navigationType: NavigationType
  folderCodes: Array<string>
}

export const areFolderCodesEqual = (
  firstCodes: Array<string>,
  secondCodes: Array<string>
) =>
  firstCodes.length === secondCodes.length &&
  firstCodes.every((code, index) => code === secondCodes[index])

export const useFinderFolderHistory = ({
  locationKey,
  navigationType,
  folderCodes,
}: FinderFolderHistoryOptions) => {
  const [history, setHistory] = useState({
    key: locationKey,
    entries: [{ key: locationKey, folderCodes }],
  })
  const { entries } = history
  if (
    history.key !== locationKey ||
    !areFolderCodesEqual(
      entries.find((entry) => entry.key === locationKey)?.folderCodes ?? [],
      folderCodes
    )
  ) {
    const currentEntry = { key: locationKey, folderCodes }
    const previousHistoryKey = history.key
    const updateEntries = (currentEntries: Array<FolderHistoryEntry>) => {
      const previousIndex = currentEntries.findIndex(
        (entry) => entry.key === previousHistoryKey
      )

      if (navigationType === "push") {
        const nextEntries = currentEntries.slice(0, previousIndex + 1)
        nextEntries.push(currentEntry)
        return nextEntries
      }
      if (navigationType === "replace") {
        if (previousIndex === -1) {
          return [currentEntry]
        }
        const nextEntries = currentEntries.slice()
        nextEntries[previousIndex] = currentEntry
        return nextEntries
      }
      return currentEntries.some((entry) => entry.key === locationKey)
        ? currentEntries.slice()
        : [currentEntry]
    }
    setHistory({ key: locationKey, entries: updateEntries(entries) })
  }

  return useMemo(() => {
    const currentIndex = entries.findIndex((entry) => entry.key === locationKey)
    return {
      previousFolderCodes:
        currentIndex > 0 ? entries[currentIndex - 1]?.folderCodes : undefined,
    }
  }, [entries, locationKey])
}
