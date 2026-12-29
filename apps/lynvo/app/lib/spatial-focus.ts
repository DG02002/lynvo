export type Direction = "up" | "down" | "left" | "right"

export interface Box {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

const EDGE_TOLERANCE_PX = 2

const getCenter = (box: Box) => ({
  x: (box.left + box.right) / 2,
  y: (box.top + box.bottom) / 2,
})

const sharesRow = (first: Box, second: Box): boolean =>
  Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top) >
  EDGE_TOLERANCE_PX

const getVerticalStep = (
  from: Box,
  to: Box,
  isDown: boolean
): number | undefined => {
  const step = isDown ? to.top - from.bottom : from.top - to.bottom
  return step >= -EDGE_TOLERANCE_PX ? Math.max(0, step) : undefined
}

const getHorizontalStep = (
  from: Box,
  to: Box,
  isRight: boolean
): number | undefined => {
  if (!sharesRow(from, to)) {
    return undefined
  }
  const distance = getCenter(to).x - getCenter(from).x
  const step = isRight ? distance : -distance
  return step > EDGE_TOLERANCE_PX ? step : undefined
}

export const findNextIndex = (
  boxes: ReadonlyArray<Box>,
  current: Box,
  direction: Direction
): number => {
  const isVertical = direction === "up" || direction === "down"
  const sharesColumn = (box: Box) =>
    Math.min(box.right, current.right) - Math.max(box.left, current.left) >
    EDGE_TOLERANCE_PX
  const preferColumn =
    isVertical &&
    boxes.some(
      (box) =>
        sharesColumn(box) &&
        getVerticalStep(current, box, direction === "down") !== undefined
    )
  const from = getCenter(current)
  let best = { index: -1, step: Infinity, drift: Infinity }
  for (const [index, box] of boxes.entries()) {
    if (preferColumn && !sharesColumn(box)) {
      continue
    }
    const step = isVertical
      ? getVerticalStep(current, box, direction === "down")
      : getHorizontalStep(current, box, direction === "right")
    if (step === undefined) {
      continue
    }
    const to = getCenter(box)
    const drift = isVertical ? Math.abs(to.x - from.x) : Math.abs(to.y - from.y)
    const isCloser = step < best.step - EDGE_TOLERANCE_PX
    const isAsClose = Math.abs(step - best.step) <= EDGE_TOLERANCE_PX
    if (isCloser || (isAsClose && drift < best.drift)) {
      best = { index, step, drift }
    }
  }
  return best.index
}
