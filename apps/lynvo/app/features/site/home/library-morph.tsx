import type { CSSVariableStyle } from "~/lib/style"

type PieceStyle = CSSVariableStyle<
  | "--piece-left"
  | "--piece-top"
  | "--piece-width"
  | "--piece-height"
  | "--piece-image-size"
  | "--piece-image-position"
  | "--piece-away-x"
  | "--piece-away-y"
  | "--piece-away-scale"
  | "--piece-delay"
  | "--piece-radius"
>

interface Point {
  readonly left: number
  readonly top: number
}

interface Box extends Point {
  readonly width: number
  readonly height: number
}

interface MorphItem {
  readonly row: { readonly top: number; readonly width: number }
  readonly poster: Point
  readonly caption: Omit<Box, "top">
}

interface MorphScreen {
  readonly className: string
  readonly width: number
  readonly height: number
  readonly heading: Box
  readonly icon: Point & { readonly size: number }
  readonly title: {
    readonly left: number
    readonly height: number
    readonly fontSize: number
  }
  readonly poster: {
    readonly width: number
    readonly height: number
    readonly radius: number
  }
  readonly caption: {
    readonly offset: number
    readonly fontSize: number
  }
  readonly items: ReadonlyArray<MorphItem>
}

const ITEM_DELAY_MS = 16
const TEXT_MARGIN = 6

const DESKTOP_SCREEN: MorphScreen = {
  className: "max-sm:hidden",
  width: 2940,
  height: 1672,
  heading: { left: 80, top: 370, width: 220, height: 58 },
  icon: { left: 168, top: 42, size: 48 },
  title: { left: 248, height: 42, fontSize: 36 },
  poster: { width: 423, height: 635, radius: 36 },
  caption: { offset: 663, fontSize: 32 },
  items: [
    {
      row: { top: 518, width: 942 },
      poster: { left: 80, top: 464 },
      caption: { left: 139, width: 305, height: 40 },
    },
    {
      row: { top: 712, width: 987 },
      poster: { left: 551, top: 464 },
      caption: { left: 592, width: 343, height: 40 },
    },
    {
      row: { top: 906, width: 914 },
      poster: { left: 1023, top: 464 },
      caption: { left: 1079, width: 311, height: 40 },
    },
    {
      row: { top: 1100, width: 904 },
      poster: { left: 1494, top: 464 },
      caption: { left: 1570, width: 271, height: 40 },
    },
    {
      row: { top: 1294, width: 963 },
      poster: { left: 1965, top: 464 },
      caption: { left: 2016, width: 322, height: 40 },
    },
    {
      row: { top: 1488, width: 1208 },
      poster: { left: 2437, top: 464 },
      caption: { left: 2456, width: 385, height: 40 },
    },
    {
      row: { top: 1682, width: 884 },
      poster: { left: 80, top: 1283 },
      caption: { left: 165, width: 253, height: 40 },
    },
    {
      row: { top: 1876, width: 755 },
      poster: { left: 551, top: 1283 },
      caption: { left: 638, width: 249, height: 40 },
    },
    {
      row: { top: 2070, width: 1100 },
      poster: { left: 1023, top: 1283 },
      caption: { left: 1055, width: 360, height: 40 },
    },
    {
      row: { top: 2264, width: 1100 },
      poster: { left: 1494, top: 1283 },
      caption: { left: 1542, width: 328, height: 40 },
    },
    {
      row: { top: 2458, width: 1100 },
      poster: { left: 1965, top: 1283 },
      caption: { left: 2031, width: 291, height: 40 },
    },
    {
      row: { top: 2652, width: 1100 },
      poster: { left: 2437, top: 1283 },
      caption: { left: 2499, width: 299, height: 40 },
    },
  ],
}

const PHONE_SCREEN: MorphScreen = {
  className: "sm:hidden",
  width: 1236,
  height: 2772,
  heading: { left: 72, top: 477, width: 320, height: 87 },
  icon: { left: 168, top: 93, size: 72 },
  title: { left: 252, height: 111, fontSize: 42 },
  poster: { width: 510, height: 765, radius: 42 },
  caption: { offset: 807, fontSize: 48 },
  items: [
    {
      row: { top: 669, width: 671 },
      poster: { left: 72, top: 618 },
      caption: { left: 98, width: 458, height: 60 },
    },
    {
      row: { top: 1020, width: 632 },
      poster: { left: 654, top: 618 },
      caption: { left: 758, width: 301, height: 132 },
    },
    {
      row: { top: 1311, width: 557 },
      poster: { left: 72, top: 1659 },
      caption: { left: 94, width: 467, height: 60 },
    },
    {
      row: { top: 1602, width: 627 },
      poster: { left: 654, top: 1659 },
      caption: { left: 706, width: 406, height: 60 },
    },
    {
      row: { top: 1893, width: 605 },
      poster: { left: 72, top: 2700 },
      caption: { left: 85, width: 484, height: 60 },
    },
    {
      row: { top: 2184, width: 671 },
      poster: { left: 654, top: 2700 },
      caption: { left: 736, width: 346, height: 132 },
    },
  ],
}

const percent = (part: number, whole: number): string =>
  `${(part / whole) * 100}%`

const withMargin = ({ left, top, width, height }: Box): Box => ({
  left: left - TEXT_MARGIN,
  top: top - TEXT_MARGIN,
  width: width + TEXT_MARGIN * 2,
  height: height + TEXT_MARGIN * 2,
})

const MorphPiece = ({
  kind,
  screen,
  box,
  away,
  awayScale = 1,
  order = 0,
  radius = 0,
}: {
  readonly kind: "row" | "caption" | "poster"
  readonly screen: MorphScreen
  readonly box: Box
  readonly away: Point
  readonly awayScale?: number
  readonly order?: number
  readonly radius?: number
}) => {
  const { left, top, width, height } = box
  const pieceStyle: PieceStyle = {
    "--piece-left": percent(left, screen.width),
    "--piece-top": percent(top, screen.height),
    "--piece-width": percent(width, screen.width),
    "--piece-height": percent(height, screen.height),
    "--piece-image-size": `${percent(screen.width, width)} ${percent(screen.height, height)}`,
    "--piece-image-position": `${percent(left, screen.width - width)} ${percent(top, screen.height - height)}`,
    "--piece-away-x": percent(away.left - left, width),
    "--piece-away-y": percent(away.top - top, height),
    "--piece-away-scale": String(awayScale),
    "--piece-delay": `${order * ITEM_DELAY_MS}ms`,
    "--piece-radius": `${percent(radius, width)} / ${percent(radius, height)}`,
  }
  return <span data-library-piece={kind} style={pieceStyle} />
}

const MorphItemPieces = ({
  screen,
  item,
  order,
}: {
  readonly screen: MorphScreen
  readonly item: MorphItem
  readonly order: number
}) => {
  const { icon, title, poster, caption } = screen
  const isMostlyHidden = item.poster.top + poster.height / 2 > screen.height
  const iconScale = icon.size / poster.width
  const captionScale = caption.fontSize / title.fontSize
  const rowBox = withMargin({
    left: title.left,
    top: item.row.top,
    width: item.row.width,
    height: title.height,
  })
  const captionBox = withMargin({
    ...item.caption,
    top: item.poster.top + caption.offset,
  })
  return (
    <>
      <MorphPiece
        kind="poster"
        screen={screen}
        box={{ ...item.poster, width: poster.width, height: poster.height }}
        away={
          isMostlyHidden
            ? { left: item.poster.left, top: screen.height }
            : {
                left: icon.left - icon.size / 2,
                top: item.row.top + icon.top - (poster.height * iconScale) / 2,
              }
        }
        awayScale={isMostlyHidden ? 1 : iconScale}
        order={order}
        radius={poster.radius}
      />
      <MorphPiece
        kind="row"
        screen={screen}
        box={rowBox}
        away={captionBox}
        awayScale={captionScale}
        order={order}
      />
      <MorphPiece
        kind="caption"
        screen={screen}
        box={captionBox}
        away={rowBox}
        awayScale={1 / captionScale}
        order={order}
      />
    </>
  )
}

export const LibraryMorph = () => (
  <div aria-hidden="true" data-library-morph="">
    {[DESKTOP_SCREEN, PHONE_SCREEN].map((screen) => (
      <div key={screen.className} className={screen.className}>
        <MorphPiece
          kind="row"
          screen={screen}
          box={screen.heading}
          away={screen.heading}
        />
        <MorphPiece
          kind="caption"
          screen={screen}
          box={screen.heading}
          away={screen.heading}
        />
        {screen.items.map((item, order) => (
          <MorphItemPieces
            key={item.row.top}
            screen={screen}
            item={item}
            order={order}
          />
        ))}
      </div>
    ))}
  </div>
)
