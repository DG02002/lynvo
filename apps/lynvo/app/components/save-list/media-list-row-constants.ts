import { cn } from "~/lib/utils"

export const MEDIA_LIST_ROW_TITLE_CLASS = "block text-sm md:text-lg"

export const MEDIA_LIST_ROW_META_CLASS =
  "flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground"

export const MEDIA_LIST_ROW_MENU_CELL_CLASS = "w-16 shrink-0 text-foreground"

export const MEDIA_LIST_ROW_HOVER_TINT_CLASS = "group-hover:bg-muted"

export const MEDIA_LIST_ROW_OPENED_TINT_CLASS =
  "bg-opened/15 group-hover:bg-opened/20"

export const MEDIA_LIST_ROW_OPENED_PRESS_TINT_CLASS = "active:bg-opened/30"

export const MEDIA_LIST_ROW_EXPANDED_TINT_CLASS =
  "bg-foreground/10 group-hover:bg-foreground/15"

export const MEDIA_LIST_EXPANDED_CHILDREN_TINT_CLASS = "bg-foreground/5"

export const MEDIA_LIST_CHILD_ROW_HOVER_TINT_CLASS =
  "group-hover:bg-foreground/10"

export const MEDIA_LIST_ROW_FAILED_TINT_CLASS =
  "bg-destructive/15 group-hover:bg-destructive/20"

export const MEDIA_LIST_FAILED_CHILDREN_TINT_CLASS = "bg-destructive/10"

export const MEDIA_LIST_ROW_SELECTED_TINT_CLASS =
  "bg-primary/15 group-hover:bg-primary/20 dark:bg-primary/20 dark:group-hover:bg-primary/25"

export const MEDIA_LIST_HEADER_MENU_CELL_CLASS = cn(
  "flex self-stretch items-center justify-center col-start-4",
  MEDIA_LIST_ROW_MENU_CELL_CLASS
)

export const LIBRARY_ROW_CONTENT_CLASS =
  "flex min-h-20 min-w-0 flex-1 items-center gap-0 px-3 py-4 md:gap-3 md:px-4 md:py-5"

export const MEDIA_ROW_ICON_CLASS =
  "flex size-10 shrink-0 items-center justify-center text-foreground md:size-14"

export const EPISODE_ROW_CONTENT_CLASS =
  "min-w-0 flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:gap-3 md:p-0 md:px-4 md:py-6"

export const COMPACT_ROW_CONTENT_CLASS = "min-w-0 items-center gap-3 px-4 py-6"
