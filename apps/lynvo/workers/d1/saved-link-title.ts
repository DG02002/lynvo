import {
  getAvailableUntitledFolderTitle,
  getFolderTitleFromContents,
  UNTITLED_FOLDER_TITLE,
} from "~/features/links/link-title"
import type { ExtractedLink } from "~/features/links/types"

// Only the server can number an untitled folder: it is the one place that
// sees every title in the user's Library at write time.
export const resolveUntitledFolderTitle = async ({
  database,
  userId,
  excludedLinkId,
  extractedLinks,
}: {
  database: D1Database
  userId: string
  excludedLinkId?: string | undefined
  extractedLinks: readonly ExtractedLink[]
}): Promise<string> => {
  const contentsTitle = getFolderTitleFromContents(extractedLinks)
  if (contentsTitle) {
    return contentsTitle
  }
  // A link's own title never blocks its number, so re-extracting it keeps it.
  const { results } = await database
    .prepare(
      "SELECT title FROM links WHERE user_id = ?1 AND id IS NOT ?2 AND (title = ?3 OR title LIKE ?4)"
    )
    .bind(
      userId,
      excludedLinkId ?? null,
      UNTITLED_FOLDER_TITLE,
      `${UNTITLED_FOLDER_TITLE} (%)`
    )
    .all<{ title: string | null }>()
  const takenTitles = new Set(
    results.flatMap(({ title }) => (title ? [title] : []))
  )
  return getAvailableUntitledFolderTitle(takenTitles)
}
