import { isLynvoPluginServerId } from "~shared/constants"
import { isCredentialRequiredErrorCode } from "~shared/extraction-error-codes"

import { parsePluginDomainCandidate } from "~/lib/plugin-domain"
import type {
  PluginDomainCandidate,
  PluginDomainSuggestion,
} from "~/lib/plugin-domain"

import {
  getLinkViewItemFlatMeta,
  getLinkViewItemMetadata,
} from "./link-metadata-accessors"
import type { LinkViewItem, MetaData } from "./types"

export const createPluginDomainSuggestion = (
  candidate: PluginDomainCandidate | undefined,
  meta: MetaData
): PluginDomainSuggestion | undefined => {
  if (
    !candidate ||
    !meta.pluginId ||
    !meta.pluginServerId ||
    !meta.sourceCredentialKind
  ) {
    return undefined
  }

  return {
    ...candidate,
    pluginIconUrl: meta.sourceIconUrl ?? meta.pluginIcon,
    pluginId: meta.pluginId,
    pluginName: meta.sourceName ?? meta.pluginName ?? meta.pluginId,
    pluginServerId: meta.pluginServerId,
    pluginServerName: isLynvoPluginServerId(meta.pluginServerId)
      ? undefined
      : meta.pluginName,
  }
}

/**
 * A Saved link whose latest Extraction failed because its Plugin needs
 * credentials becomes a suggestion that asks for them and retries the link.
 */
export const createCredentialRequiredSuggestion = (
  item: LinkViewItem
): PluginDomainSuggestion | undefined => {
  const latestAttempt = getLinkViewItemMetadata(item).debugLog?.at(-1)
  if (
    latestAttempt?.outcome !== "failed" ||
    !isCredentialRequiredErrorCode(latestAttempt.errorCode)
  ) {
    return undefined
  }
  const meta = getLinkViewItemFlatMeta(item)
  const suggestion = createPluginDomainSuggestion(
    parsePluginDomainCandidate(item.url),
    meta
  )
  return (
    suggestion && {
      ...suggestion,
      requiredCredentialKind: meta.sourceCredentialKind,
      retryUrl: item.url,
    }
  )
}
