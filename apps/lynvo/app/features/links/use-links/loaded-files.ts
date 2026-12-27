import type { LinkFiles, SavedLinkApiRecord } from "~shared/api-contracts"
import type { SyncOp } from "~shared/realtime-messages"

import {
  applyLinkOperation,
  withLinkFiles,
} from "~/features/links/link-operations"
import type { LinkMetadata } from "~/features/links/types"

type FileChange = NonNullable<Extract<SyncOp, { kind: "links" }>["fileChange"]>

export type LinkFilesState = "current" | "stale" | "missing"

const EMPTY_METADATA: LinkMetadata = {
  schemaVersion: 3,
  source: {},
  extraction: { extractedLinks: [] },
  playback: { openedUrls: [] },
}

const changeFiles = (
  files: LinkFiles,
  operation: FileChange["operation"],
  version: number
): LinkFiles => {
  const { extraction, playback } = applyLinkOperation(
    withLinkFiles(EMPTY_METADATA, files),
    operation,
    Date.now()
  )
  return {
    id: files.id,
    version,
    extractedLinks: extraction.extractedLinks,
    openedUrls: playback.openedUrls,
    resolvedMirrors: playback.resolvedMirrors ?? {},
  }
}

export const createLoadedFiles = () => {
  const files = new Map<string, LinkFiles>()

  const getState = (
    linkId: string,
    record: SavedLinkApiRecord | undefined
  ): LinkFilesState => {
    const known = files.get(linkId)
    if (record && record.filesVersion === undefined) {
      return "current"
    }
    if (!known) {
      return "missing"
    }
    return known.version >= (record?.filesVersion ?? 0) ? "current" : "stale"
  }

  return {
    getState,
    get: (linkId: string) => files.get(linkId),
    ids: () => [...files.keys()],
    copy: (): ReadonlyMap<string, LinkFiles> => new Map(files),
    remove: (linkId: string): void => {
      files.delete(linkId)
    },
    clear: (): void => files.clear(),
    keepOnly: (records: ReadonlyMap<string, SavedLinkApiRecord>): void => {
      for (const linkId of files.keys()) {
        if (records.get(linkId)?.filesVersion === undefined) {
          files.delete(linkId)
        }
      }
    },
    put: (entry: LinkFiles): void => {
      if ((files.get(entry.id)?.version ?? 0) < entry.version) {
        files.set(entry.id, entry)
      }
    },
    follow: (
      { id, fromVersion, operation }: FileChange,
      nextVersion: number | undefined
    ): void => {
      const known = files.get(id)
      if (nextVersion !== undefined && known?.version === fromVersion) {
        files.set(id, changeFiles(known, operation, nextVersion))
      }
    },
  }
}
