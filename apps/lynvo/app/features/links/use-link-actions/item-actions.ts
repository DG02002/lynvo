import type { LinkItemActions } from "~/features/links/link-item-actions"
import { preloadFolderItem } from "~/features/links/use-links"

import { playLink } from "./playback-actions"
import { runCommand } from "./run-command"

export const linkItemActions: LinkItemActions = {
  play: playLink,
  showLinks: (url) => void runCommand((run) => run.hardRefresh(url)),
  remove: (url, id) => void runCommand((run) => run.library.remove(url, id)),
  removeMany: async (items) => {
    await runCommand((run) => run.library.removeMany(items))
  },
  markOpened: (itemUrl, linkUrl) =>
    void runCommand((run) =>
      run.library.change(itemUrl, { kind: "markOpened", linkUrl })
    ),
  removeLinks: (itemUrl, linkKeys) =>
    void runCommand((run) =>
      run.library.change(itemUrl, {
        kind: "removeExtractedLinks",
        linkKeys: [...linkKeys],
      })
    ),
  expandFolder: (itemUrl, linkId, linkUrl) =>
    runCommand((run) => run.expandFolder(itemUrl, linkId, linkUrl)),
  softRefresh: (url) => void runCommand((run) => run.softRefresh(url)),
  hardRefresh: (url) => void runCommand((run) => run.hardRefresh(url)),
  retry: (url) => void runCommand((run) => run.retryExtraction(url)),
  expandMirror: (itemUrl, lazyItemUrl, options) =>
    runCommand((run) => run.expandMirror(itemUrl, lazyItemUrl, options)),
  prefetchMirror: (itemUrl, lazyItemUrl) =>
    void runCommand((run) => run.prefetchMirror(itemUrl, lazyItemUrl)),
  preloadFolder: async ({ id }) =>
    id ? await preloadFolderItem(id) : undefined,
  setArtwork: (itemUrl, { providerId, title, year, mediaKind }) =>
    void runCommand((run) =>
      run.library.change(itemUrl, {
        kind: "setArtwork",
        providerId,
        title,
        year,
        mediaKind,
      })
    ),
}
