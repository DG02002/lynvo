import type { ReactNode } from "react"

import { ImmersiveBackButton } from "./immersive-back-button"
import type { ImmersiveBackLook } from "./immersive-back-button"
import { MEDIA_LIST_HEADER_MENU_CELL_CLASS } from "./media-list-row-constants"
import {
  SAVE_LIST_IMMERSIVE_HEADER_GRID_CLASS,
  SEASON_ARTWORK_ASIDE_CLASS,
} from "./save-list-layout-constants"

interface ImmersiveBrowserHeaderProps {
  readonly onNavigateBack: () => void
  readonly back?: ImmersiveBackLook
  readonly title: ReactNode
  readonly center?: ReactNode
  readonly menu: ReactNode
  readonly menuCellClassName?: string
}

export const ImmersiveBrowserHeader = ({
  onNavigateBack,
  back,
  title,
  center,
  menu,
  menuCellClassName = MEDIA_LIST_HEADER_MENU_CELL_CLASS,
}: ImmersiveBrowserHeaderProps) => (
  <header
    data-immersive-header
    className={SAVE_LIST_IMMERSIVE_HEADER_GRID_CLASS}
  >
    <div className="contents md:block md:h-full md:border-r">
      <ImmersiveBackButton look={back} onNavigateBack={onNavigateBack} />
    </div>
    {title}
    {center}
    <div className={menuCellClassName}>{menu}</div>
  </header>
)

interface SeasonArtworkAsideProps {
  readonly as?: "aside" | "div"
  readonly children: ReactNode
}

export const SeasonArtworkFrame = ({
  children,
}: {
  readonly children: ReactNode
}) => (
  <div className="save-list-group-artwork-slot mx-auto w-full max-w-60 md:max-w-none">
    <div className="save-list-group-artwork-frame relative overflow-hidden rounded-2xl border border-foreground/15 bg-muted shadow-depth-m">
      {children}
    </div>
  </div>
)

export const SeasonArtworkAside = ({
  as = "aside",
  children,
}: SeasonArtworkAsideProps) =>
  as === "div" ? (
    <div data-immersive-aside className={SEASON_ARTWORK_ASIDE_CLASS}>
      {children}
    </div>
  ) : (
    <aside data-immersive-aside className={SEASON_ARTWORK_ASIDE_CLASS}>
      {children}
    </aside>
  )
