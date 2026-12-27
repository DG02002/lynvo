import type { LinkItemActions } from "~/features/links/link-item-actions"
import type { LinkViewItem } from "~/features/links/types"

export const getFolderPreloadHandlers = (
  item: LinkViewItem | undefined,
  { preloadFolder }: LinkItemActions
) => {
  if (!item?.isMissingFiles || !preloadFolder) {
    return undefined
  }
  const preload = () => preloadFolder(item)
  return { onPointerEnter: preload, onFocus: preload }
}
