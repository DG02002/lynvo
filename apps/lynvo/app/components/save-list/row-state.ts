import {
  MEDIA_LIST_ROW_CLICKED_TINT_CLASS,
  MEDIA_LIST_ROW_FAILED_TINT_CLASS,
} from "./media-list-row-constants"

interface RowStateOptions {
  readonly isSelected?: boolean
  readonly isOpened: boolean
  readonly isClicked: boolean
  readonly status?: string
}

export const getRowState = ({
  isSelected = false,
  isOpened,
  isClicked,
  status,
}: RowStateOptions): string => {
  if (isSelected) {
    return "selected"
  }
  if (status === "failed") {
    return status
  }
  if (isOpened) {
    return "opened"
  }
  return isClicked ? "clicked" : "idle"
}

export const getStatusTint = (
  isFailed: boolean,
  isClicked: boolean
): string | undefined => {
  if (isClicked) {
    return MEDIA_LIST_ROW_CLICKED_TINT_CLASS
  }
  return isFailed ? MEDIA_LIST_ROW_FAILED_TINT_CLASS : undefined
}
