import type { LinkItemActions } from "~/features/links/link-item-actions"
import { getMediaNodeTargetOrUndefined } from "~/features/links/media-node-interaction"
import { confirmPlayback } from "~/features/links/playback-check"
import type { ExtractedLink } from "~/features/links/types"
import { beforePlayback } from "~/lib/last-place"
import { markAfterPlayback } from "~/lib/opened-confirmation-events"

type OpenPlayer = () => PlaybackHandoffResult | Promise<PlaybackHandoffResult>

export interface OpenInPlayerOptions {
  readonly url: string | undefined
  readonly itemLabel: string
  readonly markOpened: () => void
  readonly onProblem?: () => void
}

const openInPlayerAndMarkOpened = async (
  open: OpenPlayer,
  { url, itemLabel, markOpened, onProblem }: OpenInPlayerOptions
): Promise<void> => {
  beforePlayback()
  const { accepted } = await open()
  if (!accepted) {
    return
  }
  const finish = () => markAfterPlayback({ itemLabel, markOpened })
  if (url === undefined) {
    finish()
    return
  }
  void confirmPlayback(url, finish, onProblem)
}

export const openInPlayerAndLogError = (
  open: OpenPlayer,
  options: OpenInPlayerOptions
): Promise<void> =>
  openInPlayerAndMarkOpened(open, options).catch(console.error)

interface OpenPlayableAndMarkOpenedOptions {
  readonly actions: LinkItemActions
  readonly itemUrl: string
  readonly playableLink: ExtractedLink
  readonly open: OpenPlayer
  readonly markOpenedLink?: ExtractedLink
  readonly shouldPropagateError?: boolean
  readonly onProblem?: () => void
}

export const openPlayableAndMarkOpened = ({
  actions,
  itemUrl,
  playableLink,
  open,
  markOpenedLink = playableLink,
  shouldPropagateError = false,
  onProblem,
}: OpenPlayableAndMarkOpenedOptions): Promise<void> => {
  const target = getMediaNodeTargetOrUndefined(markOpenedLink)
  const options: OpenInPlayerOptions = {
    url: getMediaNodeTargetOrUndefined(playableLink),
    itemLabel: playableLink.label,
    markOpened: () => {
      if (target !== undefined) {
        actions.markOpened(itemUrl, target)
      }
    },
    onProblem,
  }

  return shouldPropagateError
    ? openInPlayerAndMarkOpened(open, options)
    : openInPlayerAndLogError(open, options)
}
