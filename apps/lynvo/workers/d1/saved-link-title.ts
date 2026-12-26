import { getFolderTitleFromContents } from "../../shared/folder-media-identity"
import type { DescendantMediaNode } from "../../shared/folder-media-identity"
import {
  getAvailableUntitledFolderTitle,
  UNTITLED_FOLDER_TITLE,
} from "../../shared/link-title"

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
  extractedLinks: ReadonlyArray<DescendantMediaNode>
}): Promise<string> => {
  const contentsTitle = getFolderTitleFromContents(extractedLinks)
  if (contentsTitle) {
    return contentsTitle
  }
  // A link's own title never blocks its number, so re-extracting it keeps it.
  // Concurrent untitled saves may choose the same display label; numbering is best-effort.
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
