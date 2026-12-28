import type { LinkListItem } from "~/features/links/types"
import {
  getSaveDateGroupKey,
  getSaveDateGroupLabel,
} from "~/lib/save-date-groups"

export interface SaveListDateGroup {
  key: string
  label: string
  items: Array<LinkListItem>
}

export const groupSaveListItems = (
  items: Array<LinkListItem>,
  currentTimeMs = Date.now()
): Array<SaveListDateGroup> => {
  const groups = new Map<string, SaveListDateGroup>()
  const sortedItems = items.toSorted(
    (firstItem, secondItem) => secondItem.timestamp - firstItem.timestamp
  )

  for (const item of sortedItems) {
    const label = getSaveDateGroupLabel(item.timestamp, currentTimeMs)
    const key = getSaveDateGroupKey(item.timestamp, currentTimeMs)
    const currentGroup = groups.get(key)
    if (currentGroup) {
      currentGroup.items.push(item)
      continue
    }
    groups.set(key, { key, label, items: [item] })
  }

  return [...groups.values()]
}
