import type { LinkOperation } from "~shared/link-operations"

import type { SavedLinkRemovalTarget } from "~/features/links/link-item-actions"
import type {
  ExtractedLink,
  LinkWriteResult,
  MetaData,
} from "~/features/links/types"

export interface LinksActions {
  add: (
    url: string,
    meta?: MetaData,
    extractedLinks?: Array<ExtractedLink>
  ) => Promise<LinkWriteResult>
  enqueue: (url: string, sourceUrl?: string) => Promise<LinkWriteResult>
  remove: (url: string, id?: string, silent?: boolean) => Promise<void>
  removeMany: (items: ReadonlyArray<SavedLinkRemovalTarget>) => Promise<void>
  change: (itemUrl: string, operation: LinkOperation) => void
}
