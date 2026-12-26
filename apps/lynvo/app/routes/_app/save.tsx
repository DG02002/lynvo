import { createFileRoute } from "@tanstack/react-router"

import { SaveList } from "~/components/save-list"
import { pageHead } from "~/lib/page-head"
import {
  SAVE_FOLDER_PATH_SEARCH_PARAM,
  SAVE_GROUP_SEARCH_PARAM,
} from "~/lib/paths"

interface SaveSearch {
  readonly [SAVE_GROUP_SEARCH_PARAM]?: string
  readonly [SAVE_FOLDER_PATH_SEARCH_PARAM]?: string
}

const validateSaveSearch = ({
  [SAVE_GROUP_SEARCH_PARAM]: group,
  [SAVE_FOLDER_PATH_SEARCH_PARAM]: path,
  ...others
}: SaveSearch): SaveSearch => ({
  ...others,
  ...(group && { [SAVE_GROUP_SEARCH_PARAM]: group }),
  ...(path && { [SAVE_FOLDER_PATH_SEARCH_PARAM]: path }),
})

export const Route = createFileRoute("/_app/save")({
  validateSearch: validateSaveSearch,
  head: () =>
    pageHead({
      title: "Save | Lynvo",
      description: "Save links to open them in your preferred Android player.",
    }),
  component: SaveList,
})
