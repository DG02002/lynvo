import { rememberLinkClick } from "~/features/links/clicked-links"
import {
  clearLinkFailure,
  reportLinkFailure,
} from "~/features/links/link-failures"
import type { LinkItemActions } from "~/features/links/link-item-actions"
import { getMediaNodeTargetOrUndefined } from "~/features/links/media-node-interaction"
import { confirmPlayback } from "~/features/links/playback-check"
import {
  describeServerFailures,
  toServerFailure,
} from "~/features/links/server-pick"
import type { ExtractedLink } from "~/features/links/types"
import { rememberPlace } from "~/lib/last-place"
import { markAfterPlayback } from "~/lib/opened-confirmation-events"

type OpenPlayer = () => PlaybackHandoffResult | Promise<PlaybackHandoffResult>

export interface OpenInPlayerOptions {
  readonly url: string | undefined
  readonly itemLabel: string
  readonly markOpened: () => void
  readonly sourceTarget?: string
  readonly blamedServer?: ExtractedLink
}

const openInPlayerAndMarkOpened = async (
  open: OpenPlayer,
  {
    url,
    itemLabel,
    markOpened,
    sourceTarget,
    blamedServer,
  }: OpenInPlayerOptions
): Promise<void> => {
  rememberPlace()
  const clickedTarget = sourceTarget ?? url
  if (clickedTarget !== undefined) {
    rememberLinkClick(clickedTarget)
  }
  const { accepted } = await open()
  if (!accepted) {
    return
  }
  const finish = () => markAfterPlayback({ itemLabel, markOpened })
  if (url === undefined) {
    finish()
    return
  }
  void confirmPlayback(
    url,
    () => {
      clearLinkFailure(url)
      finish()
    },
    ({ message, serverReason }) => {
      if (!blamedServer || sourceTarget === undefined) {
        reportLinkFailure(url, { message })
        return
      }
      const failure = toServerFailure(blamedServer, serverReason)
      reportLinkFailure(sourceTarget, {
        message: describeServerFailures([failure]),
        servers: [failure],
      })
    }
  )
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
  readonly shouldBlameSource?: boolean
}

export const openPlayableAndMarkOpened = ({
  actions,
  itemUrl,
  playableLink,
  open,
  markOpenedLink = playableLink,
  shouldPropagateError = false,
  shouldBlameSource,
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
    sourceTarget: target,
    blamedServer: shouldBlameSource ? playableLink : undefined,
  }

  return shouldPropagateError
    ? openInPlayerAndMarkOpened(open, options)
    : openInPlayerAndLogError(open, options)
}
