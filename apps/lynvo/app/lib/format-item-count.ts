export const formatItemCount = (
  itemCount: number,
  hasMoreItems = false
): string =>
  `${itemCount}${hasMoreItems ? "+" : ""} ${itemCount === 1 && !hasMoreItems ? "item" : "items"}`
