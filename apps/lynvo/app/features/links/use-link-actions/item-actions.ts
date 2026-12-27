import type { LinkItemActions } from "~/features/links/link-item-actions"
import { preloadLinkFiles } from "~/features/links/use-links"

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
  removeLink: (itemUrl, linkKey, linkUrl) =>
    void runCommand((run) =>
      run.library.change(itemUrl, {
        kind: "removeExtractedLink",
        linkKey,
        linkUrl,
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
  chooseLinks: (item) => void runCommand((run) => run.chooseLinks(item)),
  preloadFolder: ({ id }) => id && preloadLinkFiles([id]),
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
