import type { CSSVariableStyle } from "~/lib/style"

type PosterStyle = CSSVariableStyle<
  | "--poster-start-x"
  | "--poster-start-y"
  | "--poster-start-scale"
  | "--poster-delay"
  | "--poster-radius"
  | "--poster-left"
  | "--poster-top"
  | "--poster-width"
  | "--poster-height"
  | "--poster-image-size"
  | "--poster-image-position"
>

interface PosterScreen {
  readonly className: string
  readonly width: number
  readonly height: number
  readonly posterWidth: number
  readonly radius: number
  readonly rowIconX: number
  readonly posters: ReadonlyArray<{
    readonly left: number
    readonly top: number
    readonly rowY?: number
  }>
}

const POSTER_RATIO = 1.5
const HIDDEN_GAP = 40
const LONGEST_DELAY_MS = 120

const DESKTOP_SCREEN: PosterScreen = {
  className: "max-sm:hidden",
  width: 2940,
  height: 1672,
  posterWidth: 420,
  radius: 32,
  rowIconX: 168,
  posters: [
    { left: 1024, top: 466, rowY: 560 },
    { left: 80, top: 466, rowY: 948 },
    { left: 1496, top: 466, rowY: 1142 },
    { left: 1968, top: 466, rowY: 1336 },
    { left: 2440, top: 466, rowY: 1530 },
    { left: 552, top: 466, rowY: 1724 },
    { left: 80, top: 1286 },
    { left: 552, top: 1286 },
    { left: 1024, top: 1286 },
    { left: 1496, top: 1286 },
    { left: 1968, top: 1286 },
    { left: 2440, top: 1286 },
  ],
}

const PHONE_SCREEN: PosterScreen = {
  className: "sm:hidden",
  width: 1236,
  height: 2772,
  posterWidth: 510,
  radius: 48,
  rowIconX: 166,
  posters: [
    { left: 654, top: 1661, rowY: 762 },
    { left: 72, top: 1661, rowY: 1926 },
    { left: 72, top: 620, rowY: 2217 },
    { left: 654, top: 620, rowY: 2799 },
    { left: 72, top: 2702 },
    { left: 654, top: 2702 },
  ],
}

const percent = (part: number, whole: number): string =>
  `${(part / whole) * 100}%`

const LibraryPoster = ({
  screen,
  index,
}: {
  readonly screen: PosterScreen
  readonly index: number
}) => {
  const { width, height, posterWidth, radius, rowIconX, posters } = screen
  const { left, top, rowY } = posters[index]
  const posterHeight = posterWidth * POSTER_RATIO
  const distanceShare = left / (width - posterWidth)
  const isInList = rowY !== undefined
  const startX = isInList ? rowIconX - left - posterWidth / 2 : 0
  const startY = isInList
    ? rowY - top - posterHeight / 2
    : height - top + HIDDEN_GAP
  const posterStyle: PosterStyle = {
    "--poster-start-x": percent(startX, posterWidth),
    "--poster-start-y": percent(startY, posterHeight),
    "--poster-start-scale": isInList ? "0.12" : "1",
    "--poster-delay": `${Math.round((1 - distanceShare) * LONGEST_DELAY_MS)}ms`,
    "--poster-radius": `${percent(radius, posterWidth)} / ${percent(radius, posterHeight)}`,
    "--poster-left": percent(left, width),
    "--poster-top": percent(top, height),
    "--poster-width": percent(posterWidth, width),
    "--poster-height": percent(posterHeight, height),
    "--poster-image-size": `${percent(width, posterWidth)} ${percent(height, posterHeight)}`,
    "--poster-image-position": `${percent(left, width - posterWidth)} ${percent(top, height - posterHeight)}`,
  }
  return (
    <span
      data-library-poster={isInList ? "row" : "below"}
      style={posterStyle}
    />
  )
}

export const LibraryPosters = () => (
  <>
    {[DESKTOP_SCREEN, PHONE_SCREEN].map((screen) => (
      <div
        key={screen.className}
        aria-hidden="true"
        className={screen.className}
      >
        {screen.posters.map(({ left, top }, index) => (
          <LibraryPoster key={`${left}-${top}`} screen={screen} index={index} />
        ))}
      </div>
    ))}
  </>
)
