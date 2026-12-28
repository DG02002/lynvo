import { createFileRoute } from "@tanstack/react-router"

import { SaveList } from "~/components/save-list"
import { loadOpenView } from "~/components/save-list/save-views"
import { restoreLibrary } from "~/features/links/use-links"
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
  beforeLoad: async ({ location, search }) => {
    await Promise.all([
      restoreLibrary(),
      loadOpenView(
        location.pathname,
        search[SAVE_GROUP_SEARCH_PARAM] !== undefined
      ),
    ])
  },
  head: () =>
    pageHead({
      title: "Save",
      site: "Lynvo",
      description: "Save links to open them in your preferred Android player.",
    }),
  component: SaveList,
})
